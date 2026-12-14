// End-to-end check against a running `wrangler dev` (default http://localhost:8787).
// Usage: node scripts/geo.mjs [baseUrl] [participants]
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
const { id: actId } = await api("/api/activities", { method: "POST", body: { title: `Uji peta ${RUN}`, identity_mode: "nickname" } });
const roundId = (await api(`/api/activities/${actId}`)).rounds[0].id;
const badC = await api(`/api/rounds/${roundId}/questions`, { method: "PUT", body: { questions: [{ type: "geo", prompt: "Di mana?", config: { center: [95, 10], zoom: 4 } }] } });
ok(badC.status === 400, "peta: pusat di luar rentang ditolak");
const badZ = await api(`/api/rounds/${roundId}/questions`, { method: "PUT", body: { questions: [{ type: "geo", prompt: "Di mana?", config: { center: [-6, 106], zoom: 40 } }] } });
ok(badZ.status === 400, "peta: zoom di luar rentang ditolak");
const put = await api(`/api/rounds/${roundId}/questions`, { method: "PUT", body: { questions: [{ type: "geo", prompt: "Di mana lokasi desa Anda?", config: { center: [-6.2, 106.8], zoom: 6 }, anonymous: true }] } });
ok(put.ids?.length === 1, "simpan pertanyaan peta");
const s = await api(`/api/sessions/activity/${actId}`, { method: "POST", body: { roundId } });
const host = await connect(`/api/ws/${s.code}?role=host`, { cookie });
const ps = [];
for (let i = 0; i < 4; i++) { const j = await api(`/api/join/${s.code}`, { method: "POST", body: { nickname: `P${i}` } }); ps.push({ ...j, i, c: await connect(`/api/ws/${s.code}?role=participant&pid=${j.participantId}&token=${j.ptoken}`) }); }
host.ws.send(JSON.stringify({ t: "host.start" })); await waitFor(() => host.state.status === "live");
host.ws.send(JSON.stringify({ t: "host.open" })); await waitFor(() => host.state.qState === "open");
const q = host.state.question.id;
const send = (p, a, id) => p.c.ws.send(JSON.stringify({ t: "answer", questionId: q, answer: a, requestId: `${RUN}-${id}` }));
send(ps[0], { lat: -6.2, lng: 106.8 }, "g0"); send(ps[1], { lat: -7.8, lng: 110.4 }, "g1"); send(ps[2], { lat: 120, lng: 10 }, "g2"); send(ps[3], "Jakarta", "g3");
await waitFor(() => ps[3].c.acks.has(`${RUN}-g3`) && ps[2].c.acks.has(`${RUN}-g2`));
ok(ps[2].c.acks.get(`${RUN}-g2`).ok === false && ps[3].c.acks.get(`${RUN}-g3`).ok === false, "peta: koordinat tidak valid dan teks biasa ditolak");
await waitFor(() => host.state.summary?.geo?.length === 2);
ok(host.state.summary.geo.length === 2, "peta: host melihat 2 lokasi");
host.ws.send(JSON.stringify({ t: "host.end" })); await waitFor(() => host.state.status === "ended"); await sleep(1500);
const rs = await api(`/api/activities/${actId}/responses?limit=100`);
ok(rs.responses.length === 2, `2 lokasi tersimpan di D1 (${rs.responses.length})`);
ok(rs.responses.every((r) => r.participant_id === null && typeof r.answer.lat === "number"), "lokasi anonim tersimpan tanpa id peserta");
console.log(failed ? `\n${failed} GAGAL` : "\nSEMUA PEMERIKSAAN LULUS");
process.exit(failed ? 1 : 0);
