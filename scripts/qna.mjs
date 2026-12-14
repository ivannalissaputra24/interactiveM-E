// End-to-end check against a running `wrangler dev` (default http://localhost:8787).
// Usage: node scripts/e2e.mjs [baseUrl] [participants]
import WebSocket from "ws";

const BASE = process.argv[2] ?? "http://localhost:8787";
const N = Number(process.argv[3] ?? 50);
const WS = BASE.replace(/^http/, "ws");
let cookie = "";
let failed = 0;
const ok = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) failed++; };
const RUN = Math.random().toString(36).slice(2, 8);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, { method = "GET", body, raw } = {}) {
  const res = await fetch(BASE + path, { method, headers: { "content-type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = res.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0];
  return raw ? res : { status: res.status, ...(await res.json().catch(() => ({}))) };
}

function connect(path, headers = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS + path, { headers });
    const c = { ws, state: null, acks: new Map(), msgs: [] };
    ws.on("message", (d) => {
      const m = JSON.parse(d.toString());
      if (m.t === "state" && !c.state) setTimeout(() => resolve(c), 0);
      c.msgs.push(m);
      if (m.t === "state") c.state = m.state;
      if (m.t === "ack") c.acks.set(m.requestId, m);
    });
    ws.on("error", reject);
  });
}
const waitFor = async (fn, ms = 5000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(30); } return false; };



await api("/api/auth/login", { method: "POST", body: { email: "admin@test.id", password: "rahasia123" } });
const { id: actId } = await api("/api/activities", { method: "POST", body: { title: `Uji tanya jawab ${RUN}`, identity_mode: "nickname" } });
const roundId = (await api(`/api/activities/${actId}`)).rounds[0].id;
await api(`/api/rounds/${roundId}/questions`, { method: "PUT", body: { questions: [{ type: "qna", prompt: "Apa pertanyaan Anda?", config: {}, max_responses: 2 }] } });
const s = await api(`/api/sessions/activity/${actId}`, { method: "POST", body: { roundId } });
const host = await connect(`/api/ws/${s.code}?role=host`, { cookie });
const ps = [];
for (let i = 0; i < 4; i++) { const j = await api(`/api/join/${s.code}`, { method: "POST", body: { nickname: `P${i}` } }); ps.push({ ...j, i, c: await connect(`/api/ws/${s.code}?role=participant&pid=${j.participantId}&token=${j.ptoken}`) }); }
host.ws.send(JSON.stringify({ t: "host.start" })); await waitFor(() => host.state.status === "live");
host.ws.send(JSON.stringify({ t: "host.open" })); await waitFor(() => host.state.qState === "open");
const q = host.state.question.id;
const ans = (p, text, id) => p.c.ws.send(JSON.stringify({ t: "answer", questionId: q, answer: text, requestId: `${RUN}-${id}` }));
ans(ps[0], "Kapan sertifikat dibagikan?", "a"); ans(ps[1], "Apakah materi bisa diunduh?", "b");
await waitFor(() => host.state.qna?.length === 2);
ok(host.state.qna.length === 2 && host.state.qna.every((x) => x.votes === 0), "host melihat 2 pertanyaan tanpa dukungan");
const second = host.state.qna.find((x) => x.text.startsWith("Apakah")).id, first = host.state.qna.find((x) => x.text.startsWith("Kapan")).id;
const vote = (p, id) => p.c.ws.send(JSON.stringify({ t: "vote", responseId: id }));
vote(ps[0], second); vote(ps[1], second); vote(ps[2], second); vote(ps[2], second); vote(ps[3], first);
await waitFor(() => host.state.qna[0].votes === 3);
ok(host.state.qna[0].id === second && host.state.qna[0].votes === 3 && host.state.qna[1].votes === 1, "dukungan dihitung dan diurutkan; suara ganda diabaikan");
ps[2].c.ws.send(JSON.stringify({ t: "ping" })); await waitFor(() => ps[2].c.state.qna?.[0]?.voted === true);
ok(ps[2].c.state.qna[0].voted === true && ps[2].c.state.qna[0].votes === 3, "peserta melihat daftar, jumlah, dan status dukungannya sendiri");
ok(ps[3].c.state.qna.find((x) => x.id === first).voted === true && ps[3].c.state.qna.find((x) => x.id === second).voted === false, "status dukungan per peserta");
vote(ps[0], "rsp_tidak_ada");
host.ws.send(JSON.stringify({ t: "host.close" })); await waitFor(() => host.state.qState === "closed");
vote(ps[3], second); await sleep(300);
ok(host.state.qna.find((x) => x.id === second).votes === 3, "dukungan setelah pertanyaan ditutup diabaikan");
host.ws.send(JSON.stringify({ t: "host.end" })); await waitFor(() => host.state.status === "ended"); await sleep(2500);
const ds = await api(`/api/activities/${actId}/dataset`);
const vm = Object.fromEntries(ds.votes.map((v) => [v.response_id, v.n]));
ok(vm[second] === 3 && vm[first] === 1 && Object.keys(vm).length === 2, `dukungan tersimpan di D1 (${JSON.stringify(vm)})`);
console.log(failed ? `\n${failed} GAGAL` : "\nSEMUA PEMERIKSAAN LULUS");
process.exit(failed ? 1 : 0);
