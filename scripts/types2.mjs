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
const { id: actId } = await api("/api/activities", { method: "POST", body: { title: `Uji tipe gambar ${RUN}`, identity_mode: "nickname" } });
const roundId = (await api(`/api/activities/${actId}`)).rounds[0].id;
const img = "https://example.com/a.png";
const bad1 = await api(`/api/rounds/${roundId}/questions`, { method: "PUT", body: { questions: [{ type: "pin", prompt: "Tandai", config: {}, anonymous: true }] } });
ok(bad1.status === 400, "pin tanpa gambar ditolak");
const bad2 = await api(`/api/rounds/${roundId}/questions`, { method: "PUT", body: { questions: [{ type: "image", prompt: "Pilih", config: { options: ["a", "b"], images: [img] }, correct: 0, points: 10 }] } });
ok(bad2.status === 400, "pilihan gambar tanpa gambar di tiap opsi ditolak");
const put = await api(`/api/rounds/${roundId}/questions`, { method: "PUT", body: { questions: [
  { type: "image", prompt: "Mana apel?", config: { options: ["Apel", "Jeruk"], images: [img, img] }, correct: 0, points: 100, time_limit_s: 30 },
  { type: "pin", prompt: "Tandai lokasi kantor", config: {}, media_url: img, anonymous: true },
  { type: "qna", prompt: "Apa pertanyaan Anda?", config: {}, max_responses: 2 },
] } });
ok(put.ids?.length === 3, "simpan pilihan gambar, pin, dan tanya jawab");
const s = await api(`/api/sessions/activity/${actId}`, { method: "POST", body: { roundId } });
const host = await connect(`/api/ws/${s.code}?role=host`, { cookie });
const ps = [];
for (let i = 0; i < 4; i++) { const j = await api(`/api/join/${s.code}`, { method: "POST", body: { nickname: `P${i}` } }); ps.push({ ...j, i, c: await connect(`/api/ws/${s.code}?role=participant&pid=${j.participantId}&token=${j.ptoken}`) }); }
host.ws.send(JSON.stringify({ t: "host.start" })); await waitFor(() => host.state.status === "live");
host.ws.send(JSON.stringify({ t: "host.open" })); await waitFor(() => host.state.qState === "open");
const send = (p, qid, a, id) => p.c.ws.send(JSON.stringify({ t: "answer", questionId: qid, answer: a, requestId: `${RUN}-${id}` }));
let q = host.state.question.id;
ok(ps[0].c.state.question.correct === null, "pilihan gambar: kunci tidak dikirim ke peserta");
send(ps[0], q, 0, "i0"); send(ps[1], q, 0, "i1"); send(ps[2], q, 1, "i2"); send(ps[3], q, 5, "i3");
await waitFor(() => ps[3].c.acks.has(`${RUN}-i3`));
ok(ps[3].c.acks.get(`${RUN}-i3`).ok === false, "pilihan gambar: indeks di luar jangkauan ditolak");
await waitFor(() => host.state.answeredCount === 3);
ok(Math.abs(host.state.summary.correctRate - 2 / 3) < 1e-9, "pilihan gambar: 2 dari 3 benar");
host.ws.send(JSON.stringify({ t: "host.close" })); await waitFor(() => host.state.qState === "closed");

host.ws.send(JSON.stringify({ t: "host.goto", index: 1 })); host.ws.send(JSON.stringify({ t: "host.open" }));
await waitFor(() => host.state.qIndex === 1 && host.state.qState === "open"); q = host.state.question.id;
send(ps[0], q, { x: 0.2, y: 0.3 }, "p0"); send(ps[1], q, { x: 0.25, y: 0.35 }, "p1"); send(ps[2], q, { x: 2, y: 0.1 }, "p2"); send(ps[3], q, "x", "p3");
await waitFor(() => ps[3].c.acks.has(`${RUN}-p3`) && ps[2].c.acks.has(`${RUN}-p2`));
ok(ps[2].c.acks.get(`${RUN}-p2`).ok === false && ps[3].c.acks.get(`${RUN}-p3`).ok === false, "pin: titik di luar gambar atau salah bentuk ditolak");
await waitFor(() => host.state.summary?.pins.length === 2);
ok(host.state.summary.pins.length === 2, "pin: host melihat 2 titik");
host.ws.send(JSON.stringify({ t: "host.close" })); await waitFor(() => host.state.qState === "closed");

host.ws.send(JSON.stringify({ t: "host.goto", index: 2 })); host.ws.send(JSON.stringify({ t: "host.open" }));
await waitFor(() => host.state.qIndex === 2 && host.state.qState === "open"); q = host.state.question.id;
send(ps[0], q, "Kapan sertifikat dibagikan?", "q0"); send(ps[1], q, "Apakah materi bisa diunduh?", "q1");
await waitFor(() => host.state.summary?.texts.length === 2);
ok(host.state.summary.texts.length === 2, "tanya jawab: host melihat pertanyaan peserta");
host.ws.send(JSON.stringify({ t: "host.reveal", visible: true }));
host.ws.send(JSON.stringify({ t: "host.close" })); await waitFor(() => host.state.qState === "closed");
await sleep(300);
ok(ps[2].c.state.summary === null, "tanya jawab: peserta lain tidak melihat daftar pertanyaan");
host.ws.send(JSON.stringify({ t: "host.end" })); await waitFor(() => host.state.status === "ended"); await sleep(1500);
const rs = await api(`/api/activities/${actId}/responses?limit=100`);
ok(rs.responses.length === 7, `7 jawaban tersimpan di D1 (${rs.responses.length})`);
const pins = rs.responses.filter((r) => r.answer && typeof r.answer === "object" && "x" in r.answer);
ok(pins.length === 2 && pins.every((r) => r.participant_id === null), "pin anonim tersimpan tanpa id peserta");
console.log(failed ? `\n${failed} GAGAL` : "\nSEMUA PEMERIKSAAN LULUS");
process.exit(failed ? 1 : 0);
