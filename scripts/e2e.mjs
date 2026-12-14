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

// 1. administrator login (create on first run)
const st = await api("/api/auth/status");
if (st.needsSetup) await api("/api/auth/setup", { method: "POST", body: { email: "admin@test.id", name: "Admin Uji", password: "rahasia123" } });
else await api("/api/auth/login", { method: "POST", body: { email: "admin@test.id", password: "rahasia123" } });
ok((await api("/api/me")).user?.role === "admin", "login administrator");

// 2. activity + questions
const { id: actId } = await api("/api/activities", { method: "POST", body: { title: `Uji e2e ${Date.now()}`, identity_mode: "nickname" } });
const detail = await api(`/api/activities/${actId}`);
const roundId = detail.rounds[0].id;
const put = await api(`/api/rounds/${roundId}/questions`, { method: "PUT", body: { questions: [
  { type: "mcq", prompt: "Ibu kota Indonesia?", config: { options: ["Bandung", "Jakarta", "Surabaya"] }, correct: 1, points: 100, time_limit_s: 30, explanation: "Jakarta (sementara)." },
  { type: "likert", prompt: "Saya puas dengan pelatihan ini", config: { scaleMin: 1, scaleMax: 5 }, anonymous: true },
  { type: "wordcloud", prompt: "Satu kata tentang pelatihan", config: {}, max_responses: 2 },
] } });
ok(put.ids?.length === 3, "simpan 3 pertanyaan");
const bad = await api(`/api/rounds/${roundId}/questions`, { method: "PUT", body: { questions: [{ type: "mcq", prompt: "x", config: { options: ["a"] } }] } });
ok(bad.status === 400, "validasi menolak pilihan kurang dari 2");

const s = await api(`/api/sessions/activity/${actId}`, { method: "POST", body: { roundId } });
ok(!!s.code, `buat sesi, kode ${s.code}`);

// 3. host + participants
const host = await connect(`/api/ws/${s.code}?role=host`, { cookie });
ok(host.state?.status === "lobby", "host terhubung, status lobi");
const noAuth = await connect(`/api/ws/${s.code}?role=host`).then(() => false, () => true);
ok(noAuth, "host tanpa login ditolak");

const people = [];
for (let i = 0; i < N; i++) {
  const j = await api(`/api/join/${s.code}`, { method: "POST", body: { nickname: `Peserta${i}` } });
  const c = await connect(`/api/ws/${s.code}?role=participant&pid=${j.participantId}&token=${j.ptoken}`);
  people.push({ ...j, c, i });
}
ok(people.length === N, `${N} peserta bergabung`);
const dupName = await api(`/api/join/${s.code}`, { method: "POST", body: { nickname: "peserta0" } });
ok(dupName.status === 409, "nama panggilan ganda ditolak");
await waitFor(() => host.state?.participantCount === N);
ok(host.state.participantCount === N && host.state.online === N, "host melihat jumlah peserta tanpa refresh");

host.ws.send(JSON.stringify({ t: "host.start" }));
await waitFor(() => host.state.status === "live");
host.ws.send(JSON.stringify({ t: "host.open" }));
await waitFor(() => host.state.qState === "open");
ok(people[0].c.state.question && people[0].c.state.question.correct === null, "peserta tidak menerima kunci jawaban");

// Q1: even index answers correctly (1), odd wrong (0). One participant double-taps with the same requestId.
const q1 = host.state.question.id;
for (const p of people) p.c.ws.send(JSON.stringify({ t: "answer", questionId: q1, answer: p.i % 2 === 0 ? 1 : 0, requestId: `${RUN}-r1-${p.i}` }));
people[0].c.ws.send(JSON.stringify({ t: "answer", questionId: q1, answer: 1, requestId: `${RUN}-r1-0` })); // retry
people[1].c.ws.send(JSON.stringify({ t: "answer", questionId: q1, answer: 1, requestId: `${RUN}-r1-1-second` })); // second answer, new id
await waitFor(() => host.state.answeredCount === N);
ok(host.state.answeredCount === N, `host melihat ${N} jawaban masuk secara langsung`);
ok(host.state.summary.total === N, "ringkasan hanya menghitung satu jawaban per peserta");
ok(people[0].c.acks.get(`${RUN}-r1-0`)?.duplicate === true || people[0].c.acks.get(`${RUN}-r1-0`)?.ok, "kirim ulang dengan requestId sama aman");
await sleep(200);
ok(people[1].c.acks.get(`${RUN}-r1-1-second`)?.ok === false, "jawaban kedua di atas batas ditolak");

// reconnect: a participant drops and returns mid-question
people[2].c.ws.terminate();
await sleep(100);
people[2].c = await connect(`/api/ws/${s.code}?role=participant&pid=${people[2].participantId}&token=${people[2].ptoken}`);
ok(people[2].c.state.me.answered === 1 && people[2].c.state.qIndex === 0, "peserta yang terputus kembali di posisi yang sama");
// host refresh
host.ws.terminate();
const host2 = await connect(`/api/ws/${s.code}?role=host`, { cookie });
ok(host2.state.qIndex === 0 && host2.state.qState === "open" && host2.state.answeredCount === N, "refresh fasilitator memulihkan keadaan");

host2.ws.send(JSON.stringify({ t: "host.close" }));
await waitFor(() => people[0].c.state.qState === "closed");
const me0 = people[0].c.state.me, me1 = people[1].c.state.me;
ok(me0.result?.correct === true && me0.result.points > 0, `umpan balik benar untuk peserta yang menjawab benar (${me0.result?.points} poin)`);
ok(me1.result?.correct === false, "umpan balik salah untuk jawaban salah");
ok(people[0].c.state.leaderboard?.[0]?.points > 0, "papan peringkat tampil setelah pertanyaan ditutup");
ok(people[0].c.state.summary === null, "hasil disembunyikan dari peserta sebelum dibuka");
host2.ws.send(JSON.stringify({ t: "host.reveal", visible: true }));
await waitFor(() => people[0].c.state.summary);
ok(people[0].c.state.summary?.counts?.[1] === Math.ceil(N / 2), "hasil terlihat setelah fasilitator membukanya");

// Q2: anonymous likert
host2.ws.send(JSON.stringify({ t: "host.goto", index: 1 }));
host2.ws.send(JSON.stringify({ t: "host.open" }));
await waitFor(() => host2.state.qState === "open" && host2.state.qIndex === 1);
const q2 = host2.state.question.id;
for (const p of people) p.c.ws.send(JSON.stringify({ t: "answer", questionId: q2, answer: (p.i % 5) + 1, requestId: `${RUN}-r2-${p.i}` }));
await waitFor(() => host2.state.answeredCount === N);
ok(host2.state.answeredCount === N && Math.abs(host2.state.summary.mean - 3) < 0.5, "pertanyaan anonim terkumpul");

// Q3 wordcloud, then wrong answer type is rejected
host2.ws.send(JSON.stringify({ t: "host.goto", index: 2 })); host2.ws.send(JSON.stringify({ t: "host.open" }));
await waitFor(() => host2.state.qIndex === 2 && host2.state.qState === "open");
const q3 = host2.state.question.id;
people[0].c.ws.send(JSON.stringify({ t: "answer", questionId: q3, answer: 42, requestId: "bad-type" }));
for (const p of people.slice(0, 10)) p.c.ws.send(JSON.stringify({ t: "answer", questionId: q3, answer: "Seru", requestId: `${RUN}-r3-${p.i}` }));
await waitFor(() => host2.state.summary.words[0]?.count === 10);
ok(people[0].c.acks.get("bad-type")?.ok === false, "tipe jawaban salah ditolak");
ok(host2.state.summary.words[0]?.text === "seru" && host2.state.summary.words[0].count === 10, "word cloud menghitung kata");

// 4. end session and verify D1 contents: nothing lost, nothing duplicated
host2.ws.send(JSON.stringify({ t: "host.end" }));
await waitFor(() => host2.msgs.some((m) => m.t === "ended"));
const expected = N + N + 10;
let rows = [];
await waitFor(async () => false, 100);
for (let t = 0; t < 20; t++) {
  const r = await api(`/api/activities/${actId}/responses?limit=5000`);
  rows = r.responses ?? [];
  if (rows.length >= expected) break;
  await sleep(250);
}
ok(rows.length === expected, `D1 berisi ${rows.length} jawaban (diharapkan ${expected}), tanpa duplikat`);
ok(new Set(rows.map((r) => r.id)).size === rows.length, "id jawaban unik");
const anon = rows.filter((r) => r.question_id === q2);
ok(anon.length === N && anon.every((r) => r.participant_id === null), "jawaban anonim tidak menyimpan id peserta");
const ds = await api(`/api/activities/${actId}/dataset`);
ok(ds.sessions[0].status === "ended", "status sesi di D1 = berakhir");

console.log(failed ? `\n${failed} PEMERIKSAAN GAGAL` : "\nSEMUA PEMERIKSAAN LULUS");
process.exit(failed ? 1 : 0);
