// Crash-recovery check. Phase "a" collects answers; the caller then kills and restarts the server; phase "b" verifies nothing was lost.
import WebSocket from "ws";
import fs from "node:fs";
const BASE = "http://localhost:8787", WS = "ws://localhost:8787", phase = process.argv[2], FILE = "/tmp/rec.json";
let cookie = "";
const api = async (p, o = {}) => { const r = await fetch(BASE + p, { method: o.body ? (o.method ?? "POST") : (o.method ?? "GET"), headers: { "content-type": "application/json", cookie }, body: o.body ? JSON.stringify(o.body) : undefined }); const s = r.headers.get("set-cookie"); if (s) cookie = s.split(";")[0]; return r.json(); };
const connect = (path, headers = {}) => new Promise((res, rej) => { const ws = new WebSocket(WS + path, { headers }); const c = { ws, state: null }; ws.on("message", (d) => { const m = JSON.parse(d); if (m.t === "state") { const first = !c.state; c.state = m.state; if (first) res(c); } }); ws.on("error", rej); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) bad++; };
await api("/api/auth/login", { body: { email: "admin@test.id", password: "rahasia123" } });

if (phase === "a") {
  const { id } = await api("/api/activities", { body: { title: "Uji pemulihan" } });
  const d = await api(`/api/activities/${id}`);
  await api(`/api/rounds/${d.rounds[0].id}/questions`, { method: "PUT", body: { questions: [{ type: "mcq", prompt: "Q?", config: { options: ["a", "b"] }, correct: 0, points: 10 }] } });
  const s = await api(`/api/sessions/activity/${id}`, { body: { roundId: d.rounds[0].id } });
  const host = await connect(`/api/ws/${s.code}?role=host`, { cookie });
  const ppl = [];
  for (let i = 0; i < 5; i++) { const j = await api(`/api/join/${s.code}`, { body: { nickname: `P${i}` } }); ppl.push({ ...j, c: await connect(`/api/ws/${s.code}?role=participant&pid=${j.participantId}&token=${j.ptoken}`) }); }
  host.ws.send(JSON.stringify({ t: "host.start" })); await sleep(200); host.ws.send(JSON.stringify({ t: "host.open" })); await sleep(200);
  const qid = host.state.question.id;
  ppl.forEach((p, i) => p.c.ws.send(JSON.stringify({ t: "answer", questionId: qid, answer: i % 2, requestId: `rec-${i}` })));
  await sleep(300);
  ok(host.state.answeredCount === 5, "5 jawaban diterima sebelum server dimatikan");
  fs.writeFileSync(FILE, JSON.stringify({ id, code: s.code, qid, ppl: ppl.map(({ c, ...x }) => x) }));
  process.exit(bad ? 1 : 0);
} else {
  const { id, code, ppl } = JSON.parse(fs.readFileSync(FILE));
  const host = await connect(`/api/ws/${code}?role=host`, { cookie });
  ok(host.state.status === "live" && host.state.qState === "open" && host.state.answeredCount === 5, "fasilitator menemukan sesi dan 5 jawaban utuh setelah server restart");
  const p0 = await connect(`/api/ws/${code}?role=participant&pid=${ppl[0].participantId}&token=${ppl[0].ptoken}`);
  ok(p0.state.me.answered === 1, "peserta kembali dan tahu jawabannya sudah tercatat");
  p0.ws.send(JSON.stringify({ t: "answer", questionId: host.state.question.id, answer: 1, requestId: "rec-0" })); await sleep(300);
  ok(host.state.answeredCount === 5, "kirim ulang requestId lama setelah restart tidak menggandakan");
  host.ws.send(JSON.stringify({ t: "host.end" })); await sleep(1500);
  const r = await api(`/api/activities/${id}/responses`);
  ok(r.responses.length === 5 && new Set(r.responses.map((x) => x.id)).size === 5, `D1 berisi ${r.responses.length} jawaban, tanpa duplikat`);
  console.log(bad ? "GAGAL" : "PEMULIHAN BERHASIL"); process.exit(bad ? 1 : 0);
}
