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


// Teams: join validation, team board, export linkage.
await api("/api/auth/login", { method: "POST", body: { email: "admin@test.id", password: "rahasia123" } });
const { id: actId } = await api("/api/activities", { method: "POST", body: { title: `Uji tim ${RUN}`, identity_mode: "nickname", settings: { gamification: { enabled: true, leaderboard: true, timeBonus: false, streaks: false, feedback: true }, teams: ["Merah", "Biru"] } } });
const detail = await api(`/api/activities/${actId}`);
ok(JSON.stringify(detail.activity.settings.teams) === '["Merah","Biru"]', "tim tersimpan di pengaturan aktivitas");
const roundId = detail.rounds[0].id;
await api(`/api/rounds/${roundId}/questions`, { method: "PUT", body: { questions: [
  { type: "mcq", prompt: "Ibu kota?", config: { options: ["Bandung", "Jakarta"] }, correct: 1, points: 100, time_limit_s: 30 },
  { type: "fib", prompt: "Ibu kota ___.", config: {}, correct: [["Indonesia"]], points: 100, time_limit_s: 30 },
  { type: "match", prompt: "Pasangkan", config: { pairs: [{ left: "a", right: "1" }, { left: "b", right: "2" }] }, correct: [0, 1], points: 100, time_limit_s: 30 },
] } });
const s = await api(`/api/sessions/activity/${actId}`, { method: "POST", body: { roundId } });
const info = await api(`/api/join/${s.code}`);
ok(info.teams?.length === 2, "info bergabung memuat daftar tim");
const noTeam = await api(`/api/join/${s.code}`, { method: "POST", body: { nickname: "X" } });
ok(noTeam.status === 400, "bergabung tanpa memilih tim ditolak");
const badTeam = await api(`/api/join/${s.code}`, { method: "POST", body: { nickname: "X", team: "Hijau" } });
ok(badTeam.status === 400, "tim yang tidak ada ditolak");
const host = await connect(`/api/ws/${s.code}?role=host`, { cookie });
const ps = [];
for (let i = 0; i < 6; i++) {
  const team = i < 4 ? "Merah" : "Biru";
  const j = await api(`/api/join/${s.code}`, { method: "POST", body: { nickname: `P${i}`, team } });
  ps.push({ ...j, i, team, c: await connect(`/api/ws/${s.code}?role=participant&pid=${j.participantId}&token=${j.ptoken}`) });
}
host.ws.send(JSON.stringify({ t: "host.start" })); await waitFor(() => host.state.status === "live");
host.ws.send(JSON.stringify({ t: "host.open" })); await waitFor(() => host.state.qState === "open");
// Merah: 2 of 4 correct (avg 50). Biru: 2 of 2 correct (avg 100).
const q1 = host.state.question.id;
for (const p of ps) p.c.ws.send(JSON.stringify({ t: "answer", questionId: q1, answer: p.team === "Biru" ? 1 : p.i < 2 ? 1 : 0, requestId: `${RUN}-a-${p.i}` }));
await waitFor(() => host.state.answeredCount === 6);
host.ws.send(JSON.stringify({ t: "host.close" })); await waitFor(() => ps[0].c.state.qState === "closed");
await waitFor(() => host.state.teamBoard?.length === 2);
const tb = host.state.teamBoard;
ok(tb[0].name === "Biru" && tb[0].avg === 100 && tb[1].name === "Merah" && tb[1].avg === 50, `papan tim memakai rata-rata per anggota (${tb.map((t) => `${t.name} ${t.avg}`).join(", ")})`);
ok(ps[4].c.state.teamBoard?.[0]?.mine === true, "peserta melihat timnya ditandai");

// fib: one right, one wrong; match: all right
host.ws.send(JSON.stringify({ t: "host.goto", index: 1 })); host.ws.send(JSON.stringify({ t: "host.open" }));
await waitFor(() => host.state.qIndex === 1 && host.state.qState === "open");
const q2 = host.state.question.id;
ps[0].c.ws.send(JSON.stringify({ t: "answer", questionId: q2, answer: ["indonesia"], requestId: `${RUN}-f0` }));
ps[1].c.ws.send(JSON.stringify({ t: "answer", questionId: q2, answer: ["malaysia"], requestId: `${RUN}-f1` }));
ps[2].c.ws.send(JSON.stringify({ t: "answer", questionId: q2, answer: [], requestId: `${RUN}-f2` }));
await waitFor(() => ps[2].c.acks.has(`${RUN}-f2`));
ok(ps[2].c.acks.get(`${RUN}-f2`).ok === false, "fib: jawaban kosong ditolak server");
await waitFor(() => host.state.answeredCount === 2);
ok(host.state.summary.correctRate === 0.5, "fib: 1 dari 2 benar");
host.ws.send(JSON.stringify({ t: "host.close" })); await waitFor(() => host.state.qState === "closed");
host.ws.send(JSON.stringify({ t: "host.goto", index: 2 })); host.ws.send(JSON.stringify({ t: "host.open" }));
await waitFor(() => host.state.qIndex === 2 && host.state.qState === "open");
const q3 = host.state.question.id;
ok(ps[0].c.state.question.correct === null, "match: peserta tidak menerima kunci");
ps[0].c.ws.send(JSON.stringify({ t: "answer", questionId: q3, answer: [0, 1], requestId: `${RUN}-m0` }));
ps[1].c.ws.send(JSON.stringify({ t: "answer", questionId: q3, answer: [1, 0], requestId: `${RUN}-m1` }));
await waitFor(() => host.state.answeredCount === 2);
ok(host.state.summary.correctRate === 0.5, "match: 1 dari 2 benar");
host.ws.send(JSON.stringify({ t: "host.close" })); await waitFor(() => host.state.qState === "closed");
host.ws.send(JSON.stringify({ t: "host.end" })); await waitFor(() => host.state.status === "ended");
await sleep(1500);
const ds = await api(`/api/activities/${actId}/dataset`);
ok(ds.teams.length === 2 && ds.sessionParticipants.filter((x) => x.team_id).length === 6, "dataset memuat tim dan keanggotaan");
const rs = await api(`/api/activities/${actId}/responses?limit=100`);
ok(rs.responses.length === 10, `10 jawaban tersimpan di D1 (${rs.responses.length})`);
const fib = rs.responses.filter((r) => Array.isArray(r.answer) && typeof r.answer[0] === "string");
ok(fib.length === 2, "jawaban fib tersimpan sebagai larik teks");
console.log(failed ? `\n${failed} GAGAL` : "\nSEMUA PEMERIKSAAN LULUS");
process.exit(failed ? 1 : 0);
