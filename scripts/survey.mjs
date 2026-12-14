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
const { id: actId } = await api("/api/activities", { method: "POST", body: { title: `Uji survei ${RUN}`, identity_mode: "nickname" } });
const roundId = (await api(`/api/activities/${actId}`)).rounds[0].id;
await api(`/api/rounds/${roundId}/questions`, { method: "PUT", body: { questions: [
  { type: "rating", prompt: "Puas?", config: { scaleMin: 1, scaleMax: 5 }, points: 0 },
  { type: "mcq", prompt: "Ibu kota?", config: { options: ["Bandung", "Jakarta"] }, correct: 1, points: 100 },
  { type: "open", prompt: "Saran?", config: {}, required: false },
] } });
const s = await api(`/api/sessions/activity/${actId}`, { method: "POST", body: { roundId, mode: "survey" } });
const list = await api(`/api/sessions/activity/${actId}`);
ok(list.sessions[0].mode === "survey" && list.sessions[0].status === "live", "survei langsung berstatus terbuka");
const host = await connect(`/api/ws/${s.code}?role=host`, { cookie });
ok(host.state.mode === "survey" && host.state.surveyCounts !== null, "host menerima mode survei dan hitungan per pertanyaan");
const ps = [];
for (let i = 0; i < 5; i++) { const j = await api(`/api/join/${s.code}`, { method: "POST", body: { nickname: `P${i}` } }); ps.push({ ...j, i, c: await connect(`/api/ws/${s.code}?role=participant&pid=${j.participantId}&token=${j.ptoken}`) }); }
const st = ps[0].c.state;
ok(st.mode === "survey" && st.survey.questions.length === 3, "peserta menerima semua pertanyaan");
ok(st.survey.questions.every((q) => q.correct === null), "kunci jawaban tidak dikirim ke peserta");
const ids = st.survey.questions.map((q) => q.id);
const send = (p, qid, a, k) => p.c.ws.send(JSON.stringify({ t: "answer", questionId: qid, answer: a, requestId: `${RUN}-${k}` }));
// Out of order, at own pace.
send(ps[0], ids[2], "Tambah contoh", "a3"); send(ps[0], ids[0], 5, "a1"); send(ps[0], ids[1], 1, "a2");
for (let i = 1; i < 5; i++) { send(ps[i], ids[0], i, `b1${i}`); send(ps[i], ids[1], i % 2, `b2${i}`); }
await waitFor(() => host.state.surveyCounts[ids[0]] === 5 && host.state.surveyCounts[ids[1]] === 5);
ok(host.state.surveyCounts[ids[2]] === 1, "hitungan per pertanyaan benar");
ps[0].c.ws.send(JSON.stringify({ t: "ping" })); await waitFor(() => Object.keys(ps[0].c.state.survey.answered).length === 3);
ok(ps[0].c.state.survey.answered[ids[1]] === 1, "peserta tahu pertanyaan mana yang sudah dijawab");
send(ps[0], ids[1], 0, "dup"); await waitFor(() => ps[0].c.acks.has(`${RUN}-dup`));
ok(ps[0].c.acks.get(`${RUN}-dup`).ok === false, "batas satu jawaban per pertanyaan tetap berlaku");
ok(ps[0].c.state.me.points === 0, "survei tidak memberi poin");
host.ws.send(JSON.stringify({ t: "host.goto", index: 1 })); host.ws.send(JSON.stringify({ t: "host.open" })); await sleep(300);
ok(host.state.qState === "idle", "perintah pacing fasilitator diabaikan pada survei");
host.ws.send(JSON.stringify({ t: "host.end" })); await waitFor(() => host.state.status === "ended");
send(ps[1], ids[2], "terlambat", "late"); await waitFor(() => ps[1].c.acks.has(`${RUN}-late`));
ok(ps[1].c.acks.get(`${RUN}-late`).ok === false, "jawaban setelah survei ditutup ditolak");
await sleep(2000);
const rs = await api(`/api/activities/${actId}/responses?limit=100`);
ok(rs.responses.length === 11, `11 jawaban tersimpan di D1 (${rs.responses.length})`);
ok(rs.responses.filter((r) => r.points !== 0).length === 0, "semua poin 0");
console.log(failed ? `\n${failed} GAGAL` : "\nSEMUA PEMERIKSAAN LULUS");
process.exit(failed ? 1 : 0);
