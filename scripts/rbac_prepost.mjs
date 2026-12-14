// Access control and pre/post checks against a running server.
import WebSocket from "ws";
const BASE = "http://localhost:8787", WS = "ws://localhost:8787";
const jar = {}; let bad = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) bad++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (who, p, o = {}) => { const r = await fetch(BASE + p, { method: o.method ?? (o.body ? "POST" : "GET"), headers: { "content-type": "application/json", cookie: jar[who] ?? "" }, body: o.body ? JSON.stringify(o.body) : undefined }); const s = r.headers.get("set-cookie"); if (s) jar[who] = s.split(";")[0]; return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const connect = (p, headers = {}) => new Promise((res, rej) => { const ws = new WebSocket(WS + p, { headers }); const c = { ws, state: null }; ws.on("message", (d) => { const m = JSON.parse(d); if (m.t === "state") { const f = !c.state; c.state = m.state; if (f) res(c); } }); ws.on("error", rej); });

await api("admin", "/api/auth/login", { body: { email: "admin@test.id", password: "rahasia123" } });
const e = `f${Date.now()}`;
for (const n of ["1", "2"]) await api("admin", "/api/users", { body: { email: `${e}-${n}@t.id`, name: `Fasilitator ${n}`, password: "rahasia123", role: "facilitator" } });
await api("f1", "/api/auth/login", { body: { email: `${e}-1@t.id`, password: "rahasia123" } });
await api("f2", "/api/auth/login", { body: { email: `${e}-2@t.id`, password: "rahasia123" } });

const { id: act } = await api("f1", "/api/activities", { body: { title: "Milik F1", identity_mode: "nickname" } });
ok((await api("f2", `/api/activities/${act}`)).status === 404, "fasilitator lain tidak bisa membuka aktivitas F1");
ok((await api("f2", `/api/activities/${act}/dataset`)).status === 404, "fasilitator lain tidak bisa membaca dataset F1");
ok((await api("f2", `/api/activities/${act}/responses`)).status === 404, "fasilitator lain tidak bisa membaca jawaban F1");
ok((await api("f2", "/api/activities")).activities.every((a) => a.id !== act), "daftar F2 tidak memuat aktivitas F1");
ok((await api("f1", "/api/users")).status === 403, "fasilitator tidak bisa membuka daftar pengguna");
ok((await api("admin", `/api/activities/${act}`)).status === 200, "administrator bisa membuka semua aktivitas");
ok((await api("none", "/api/activities")).status === 401, "tanpa login ditolak");
const d = await api("f1", `/api/activities/${act}`); const pre = d.rounds[0].id;
// Phase 2 endpoints: codebook, response codes, indicators
const cb1 = await api("f1", `/api/activities/${act}/codebook`, { body: { label: "Tema A" } });
ok(!!cb1.id, "F1 membuat kode tema");
ok((await api("f2", `/api/activities/${act}/codebook`, { body: { label: "X" } })).status === 404, "F2 tidak bisa menambah kode di aktivitas F1");
ok((await api("f2", `/api/activities/${act}/codebook/${cb1.id}`, { method: "DELETE" })).status === 404, "F2 tidak bisa menghapus kode F1");
ok((await api("f2", `/api/activities/${act}/indicators`, { body: { name: "x", question_id: null, metric: "response_rate", target: 0.5 } })).status === 404, "F2 tidak bisa menambah indikator di aktivitas F1");
ok((await api("f1", `/api/activities/${act}/indicators`, { body: { name: "x", question_id: null, metric: "correct_rate", target: 0.5 } })).status === 400, "indikator tanpa pertanyaan ditolak");
ok((await api("f1", `/api/activities/${act}/indicators`, { body: { name: "x", question_id: "qst_tidak_ada", metric: "correct_rate", target: 0.5 } })).status === 400, "pertanyaan dari luar aktivitas ditolak");
ok((await api("none", "/api/responses/abc/codes", { method: "PUT", body: { codeIds: [] } })).status === 401, "pengodean tanpa login ditolak");
ok((await api("f2", "/api/responses/abc/codes", { method: "PUT", body: { codeIds: [] } })).status === 404, "pengodean jawaban yang tidak ada ditolak");
const ws2 = await connect(`/api/ws/XXXXXX?role=host`, { cookie: jar.f2 }).then(() => false, () => true);
ok(ws2, "WebSocket host untuk kode tidak dikenal ditolak");

// pre/post
await api("f1", `/api/rounds/${pre}`, { method: "PATCH", body: { kind: "pre", title: "Pre-test" } });
await api("f1", `/api/rounds/${pre}/questions`, { method: "PUT", body: { questions: [
  { type: "mcq", prompt: "A?", config: { options: ["x", "y"] }, correct: 0, points: 10 }, { type: "tf", prompt: "B?", correct: true, points: 10 }] } });
const { id: post } = await api("f1", `/api/activities/${act}/rounds`, { body: { kind: "post", title: "Post-test", copyFromRoundId: pre } });
const dd = await api("f1", `/api/activities/${act}`);
const postQs = dd.questions.filter((q) => q.round_id === post);
ok(postQs.length === 2 && postQs.every((q) => q.source_question_id), "post-test disalin dan tertaut ke pre-test");

async function run(roundId, answers) {
  const s = await api("f1", `/api/sessions/activity/${act}`, { body: { roundId } });
  const host = await connect(`/api/ws/${s.code}?role=host`, { cookie: jar.f1 });
  const ppl = [];
  for (let i = 0; i < 4; i++) {
    const prev = globalThis.tokens?.[i];
    const j = await api("p", `/api/join/${s.code}`, { body: { nickname: `Peserta${i}`, ptoken: prev } });
    (globalThis.tokens ??= [])[i] = j.ptoken;
    ppl.push({ j, c: await connect(`/api/ws/${s.code}?role=participant&pid=${j.participantId}&token=${j.ptoken}`) });
  }
  host.ws.send(JSON.stringify({ t: "host.start" })); await sleep(150);
  for (let qi = 0; qi < 2; qi++) {
    host.ws.send(JSON.stringify({ t: "host.goto", index: qi })); host.ws.send(JSON.stringify({ t: "host.open" })); await sleep(250);
    const qid = host.state.question.id;
    ppl.forEach((p, i) => p.c.ws.send(JSON.stringify({ t: "answer", questionId: qid, answer: answers(i, qi), requestId: `${roundId}-${i}-${qi}` })));
    await sleep(300); host.ws.send(JSON.stringify({ t: "host.close" })); await sleep(150);
  }
  host.ws.send(JSON.stringify({ t: "host.end" })); await sleep(800);
}
// pre: only participant 0 answers both correctly (25%... 2 of 8 correct); post: everyone correct
await run(pre, (i, q) => (i === 0 ? (q === 0 ? 0 : true) : (q === 0 ? 1 : false)));
await run(post, (i, q) => (q === 0 ? 0 : true));
await sleep(500);
const ds = await api("f1", `/api/activities/${act}/dataset`); const rs = (await api("f1", `/api/activities/${act}/responses`)).responses;
ok(ds.participants.length === 4, "peserta dengan perangkat yang sama dikenali di sesi kedua (4 peserta, bukan 8)");
ok(rs.length === 16, `16 jawaban tersimpan (didapat ${rs.length})`);
const pre1 = rs.filter((r) => r.is_correct && ds.sessions.find((s) => s.id === r.session_id).round_id === pre).length;
const post1 = rs.filter((r) => r.is_correct && ds.sessions.find((s) => s.id === r.session_id).round_id === post).length;
ok(pre1 === 2 && post1 === 8, `benar pre=${pre1} (harap 2), post=${post1} (harap 8)`);
console.log(bad ? `\n${bad} GAGAL` : "\nSEMUA LULUS"); process.exit(bad ? 1 : 0);
