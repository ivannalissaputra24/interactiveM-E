import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { hashPassword, requireRole } from "../auth";
import { newId, nowIso } from "../util";
import { getAccessibleActivity } from "./activities";

export const data = new Hono<AppEnv>();

data.get("/dashboard", async (c) => {
  const u = c.get("user");
  const scope = u.role === "admin" ? "1=1" : "a.owner_id = ?1";
  const bind = (s: D1PreparedStatement) => (u.role === "admin" ? s : s.bind(u.id));
  const q = (sql: string) => bind(c.env.DB.prepare(sql));
  const [totals, recent, byMonth] = await c.env.DB.batch([
    q(`SELECT
      (SELECT COUNT(*) FROM activities a WHERE a.archived_at IS NULL AND ${scope}) AS activities,
      (SELECT COUNT(*) FROM sessions s JOIN activities a ON a.id = s.activity_id WHERE ${scope}) AS sessions,
      (SELECT COUNT(*) FROM sessions s JOIN activities a ON a.id = s.activity_id WHERE ${scope} AND s.status IN ('lobby','live')) AS active_sessions,
      (SELECT COUNT(*) FROM sessions s JOIN activities a ON a.id = s.activity_id WHERE ${scope} AND s.status = 'ended') AS completed_sessions,
      (SELECT COUNT(*) FROM participants p JOIN activities a ON a.id = p.activity_id WHERE ${scope}) AS participants,
      (SELECT COUNT(DISTINCT x.participant_id) FROM responses x JOIN sessions s ON s.id = x.session_id JOIN activities a ON a.id = s.activity_id WHERE ${scope} AND x.participant_id IS NOT NULL) AS active_participants,
      (SELECT COUNT(*) FROM responses x JOIN sessions s ON s.id = x.session_id JOIN activities a ON a.id = s.activity_id WHERE ${scope}) AS responses,
      (SELECT AVG(x.is_correct) FROM responses x JOIN sessions s ON s.id = x.session_id JOIN activities a ON a.id = s.activity_id WHERE ${scope} AND x.is_correct IS NOT NULL) AS avg_correct`),
    q(`SELECT s.id, s.join_code, s.status, a.id AS activity_id, a.title, r.title AS round_title, s.started_at,
        (SELECT COUNT(*) FROM session_participants sp WHERE sp.session_id = s.id) AS participants
       FROM sessions s JOIN activities a ON a.id = s.activity_id JOIN rounds r ON r.id = s.round_id
       WHERE ${scope} ORDER BY s.rowid DESC LIMIT 6`),
    q(`SELECT substr(x.submitted_at, 1, 10) AS day, COUNT(*) AS n FROM responses x JOIN sessions s ON s.id = x.session_id JOIN activities a ON a.id = s.activity_id
       WHERE ${scope} AND x.submitted_at >= date('now', '-13 days') GROUP BY day ORDER BY day`),
  ]);
  const t = totals.results[0] as any;
  return c.json({
    totals: { ...t, participation_rate: t.participants ? t.active_participants / t.participants : null },
    recent: recent.results, responsesByDay: byMonth.results,
  });
});

/** Static entities for an activity; responses come separately in pages. */
data.get("/activities/:id/dataset", async (c) => {
  const a = await getAccessibleActivity(c, c.req.param("id"));
  if (!a) return c.json({ error: "Aktivitas tidak ditemukan." }, 404);
  const id = a.id as string;
  const [rounds, questions, sessions, participants, sp, fields, attrs, cb, rc, tm, ind, vt] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT * FROM rounds WHERE activity_id = ? ORDER BY position").bind(id),
    c.env.DB.prepare("SELECT q.* FROM questions q JOIN rounds r ON r.id = q.round_id WHERE r.activity_id = ? ORDER BY r.position, q.position").bind(id),
    c.env.DB.prepare("SELECT id, round_id, join_code, status, started_at, ended_at FROM sessions WHERE activity_id = ? ORDER BY rowid").bind(id),
    c.env.DB.prepare("SELECT id, nickname, full_name, participant_code, created_at FROM participants WHERE activity_id = ?").bind(id),
    c.env.DB.prepare("SELECT sp.session_id, sp.participant_id, sp.team_id, sp.joined_at FROM session_participants sp JOIN sessions s ON s.id = sp.session_id WHERE s.activity_id = ?").bind(id),
    c.env.DB.prepare("SELECT * FROM demographic_fields WHERE activity_id = ? ORDER BY position").bind(id),
    c.env.DB.prepare("SELECT pa.participant_id, pa.field_id, pa.value FROM participant_attributes pa JOIN participants p ON p.id = pa.participant_id WHERE p.activity_id = ?").bind(id),
    c.env.DB.prepare("SELECT id, label, keywords FROM code_book WHERE activity_id = ? ORDER BY rowid").bind(id),
    c.env.DB.prepare("SELECT rc.response_id, rc.code_id FROM response_codes rc JOIN code_book b ON b.id = rc.code_id WHERE b.activity_id = ?").bind(id),
    c.env.DB.prepare("SELECT t.id, t.session_id, t.name FROM teams t JOIN sessions s ON s.id = t.session_id WHERE s.activity_id = ?").bind(id),
    c.env.DB.prepare("SELECT id, name, question_id, metric, param, target, direction FROM indicators WHERE activity_id = ? ORDER BY rowid").bind(id),
    c.env.DB.prepare("SELECT v.response_id, COUNT(*) AS n FROM response_votes v JOIN sessions s ON s.id = v.session_id WHERE s.activity_id = ? GROUP BY v.response_id").bind(id),
  ]);
  return c.json({
    activity: { id, title: a.title, identity_mode: a.identity_mode, settings: JSON.parse(a.settings_json) },
    rounds: rounds.results,
    questions: (questions.results as any[]).map((q) => ({ ...q, config: JSON.parse(q.config_json), correct: q.correct_json ? JSON.parse(q.correct_json) : null, required: !!q.required, shuffle: !!q.shuffle, anonymous: !!q.anonymous })),
    sessions: sessions.results, participants: participants.results, sessionParticipants: sp.results,
    demographics: (fields.results as any[]).map((d) => ({ ...d, options: d.options_json ? JSON.parse(d.options_json) : [] })), attributes: attrs.results,
    codebook: cb.results, codes: rc.results, teams: tm.results, indicators: ind.results, votes: vt.results,
  });
});

data.get("/activities/:id/responses", async (c) => {
  const a = await getAccessibleActivity(c, c.req.param("id"));
  if (!a) return c.json({ error: "Aktivitas tidak ditemukan." }, 404);
  const after = c.req.query("after") ?? "";
  const limit = Math.min(Number(c.req.query("limit") ?? 2000) || 2000, 5000);
  const res = await c.env.DB.prepare(
    `SELECT x.id, x.session_id, x.question_id, x.participant_id, x.seq, x.answer_json, x.is_correct, x.points, x.elapsed_ms, x.submitted_at
     FROM responses x JOIN sessions s ON s.id = x.session_id WHERE s.activity_id = ? AND x.id > ? ORDER BY x.id LIMIT ?`,
  ).bind(a.id, after, limit + 1).all<any>();
  const rows = res.results.slice(0, limit).map((r) => ({ ...r, answer: JSON.parse(r.answer_json), answer_json: undefined, is_correct: r.is_correct === null ? null : r.is_correct === 1 }));
  return c.json({ responses: rows, next: res.results.length > limit ? rows[rows.length - 1].id : null });
});

// ---- Custom indicators ----------------------------------------------------------
const IndicatorBody = z.object({
  name: z.string().trim().min(1).max(120),
  question_id: z.string().nullable(),
  metric: z.enum(["correct_rate", "mean", "top_box", "option_share", "response_rate"]),
  param: z.number().nullable().default(null),
  target: z.number().min(0).max(1000),
  direction: z.enum(["gte", "lte"]).default("gte"),
});

data.post("/activities/:id/indicators", async (c) => {
  const a = await getAccessibleActivity(c, c.req.param("id"));
  if (!a) return c.json({ error: "Aktivitas tidak ditemukan." }, 404);
  const b = IndicatorBody.safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: "Data indikator tidak valid." }, 400);
  const x = b.data;
  if (x.question_id) {
    const q = await c.env.DB.prepare("SELECT q.type FROM questions q JOIN rounds r ON r.id = q.round_id WHERE q.id = ? AND r.activity_id = ?").bind(x.question_id, a.id).first();
    if (!q) return c.json({ error: "Pertanyaan tidak ditemukan di aktivitas ini." }, 400);
  } else if (x.metric !== "response_rate") return c.json({ error: "Pilih pertanyaan untuk indikator ini." }, 400);
  if (x.metric !== "mean" && x.target > 1) return c.json({ error: "Target berupa proporsi antara 0 dan 1 (misalnya 0,8 untuk 80%)." }, 400);
  const id = newId("ind");
  await c.env.DB.prepare("INSERT INTO indicators (id, activity_id, name, question_id, metric, param, target, direction, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, a.id, x.name, x.question_id, x.metric, x.param, x.target, x.direction, nowIso()).run();
  return c.json({ id });
});

data.delete("/activities/:id/indicators/:iid", async (c) => {
  const a = await getAccessibleActivity(c, c.req.param("id"));
  if (!a) return c.json({ error: "Aktivitas tidak ditemukan." }, 404);
  await c.env.DB.prepare("DELETE FROM indicators WHERE id = ? AND activity_id = ?").bind(c.req.param("iid"), a.id).run();
  return c.json({ ok: true });
});

// ---- Manual coding of open answers -------------------------------------------
data.post("/activities/:id/codebook", async (c) => {
  const a = await getAccessibleActivity(c, c.req.param("id"));
  if (!a) return c.json({ error: "Aktivitas tidak ditemukan." }, 404);
  const label = String(((await c.req.json().catch(() => ({}))) as any).label ?? "").trim();
  if (!label || label.length > 60) return c.json({ error: "Nama kode wajib diisi, maksimal 60 karakter." }, 400);
  const dup = await c.env.DB.prepare("SELECT 1 FROM code_book WHERE activity_id = ? AND lower(label) = lower(?)").bind(a.id, label).first();
  if (dup) return c.json({ error: "Kode dengan nama itu sudah ada." }, 409);
  const id = newId("cod");
  await c.env.DB.prepare("INSERT INTO code_book (id, activity_id, label) VALUES (?, ?, ?)").bind(id, a.id, label).run();
  return c.json({ id, label });
});

data.patch("/activities/:id/codebook/:codeId", async (c) => {
  const a = await getAccessibleActivity(c, c.req.param("id"));
  if (!a) return c.json({ error: "Aktivitas tidak ditemukan." }, 404);
  const body: any = await c.req.json().catch(() => ({}));
  const keywords = String(body.keywords ?? "").trim();
  if (keywords.length > 500) return c.json({ error: "Kata kunci terlalu panjang (maksimal 500 karakter)." }, 400);
  const r = await c.env.DB.prepare("UPDATE code_book SET keywords = ? WHERE id = ? AND activity_id = ?").bind(keywords, c.req.param("codeId"), a.id).run();
  return r.meta.changes ? c.json({ ok: true }) : c.json({ error: "Kode tidak ditemukan." }, 404);
});

data.delete("/activities/:id/codebook/:codeId", async (c) => {
  const a = await getAccessibleActivity(c, c.req.param("id"));
  if (!a) return c.json({ error: "Aktivitas tidak ditemukan." }, 404);
  const codeId = c.req.param("codeId");
  const own = await c.env.DB.prepare("SELECT 1 FROM code_book WHERE id = ? AND activity_id = ?").bind(codeId, a.id).first();
  if (!own) return c.json({ error: "Kode tidak ditemukan." }, 404);
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM response_codes WHERE code_id = ?").bind(codeId),
    c.env.DB.prepare("DELETE FROM code_book WHERE id = ?").bind(codeId),
    c.env.DB.prepare("INSERT INTO audit_log (id, user_id, action, entity, entity_id, at) VALUES (?, ?, 'code.delete', 'code_book', ?, ?)").bind(newId("aud"), c.get("user").id, codeId, nowIso()),
  ]);
  return c.json({ ok: true });
});

/** Replaces the set of codes on one response. Responses themselves are never modified. */
data.put("/responses/:rid/codes", async (c) => {
  const rid = c.req.param("rid");
  const row = await c.env.DB.prepare("SELECT s.activity_id FROM responses x JOIN sessions s ON s.id = x.session_id WHERE x.id = ?").bind(rid).first<{ activity_id: string }>();
  const a = row && (await getAccessibleActivity(c, row.activity_id));
  if (!a) return c.json({ error: "Jawaban tidak ditemukan." }, 404);
  const body: any = await c.req.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body.codeIds) ? [...new Set<string>(body.codeIds.map(String))] : [];
  if (ids.length > 20) return c.json({ error: "Terlalu banyak kode pada satu jawaban." }, 400);
  if (ids.length) {
    const ok = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM code_book WHERE activity_id = ? AND id IN (${ids.map(() => "?").join(",")})`).bind(a.id, ...ids).first<{ n: number }>();
    if (ok?.n !== ids.length) return c.json({ error: "Kode tidak valid." }, 400);
  }
  const now = nowIso();
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM response_codes WHERE response_id = ?").bind(rid),
    ...ids.map((cid) => c.env.DB.prepare("INSERT INTO response_codes (response_id, code_id, coded_by, coded_at) VALUES (?, ?, ?, ?)").bind(rid, cid, c.get("user").id, now)),
  ]);
  return c.json({ ok: true });
});

// ---- Users (administrator only) ----------------------------------------------
export const users = new Hono<AppEnv>();
users.use("*", requireRole("admin"));

users.get("/", async (c) => {
  const r = await c.env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.role, u.disabled_at, u.created_at,
       (SELECT COUNT(*) FROM activities a WHERE a.owner_id = u.id AND a.archived_at IS NULL) AS activities
     FROM users u ORDER BY u.created_at`,
  ).all();
  return c.json({ users: r.results });
});

users.post("/", async (c) => {
  const b = z.object({ email: z.string().email(), name: z.string().trim().min(1).max(100), password: z.string().min(8).max(200), role: z.enum(["admin", "facilitator"]) })
    .safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: "Email valid, nama, dan kata sandi (minimal 8 karakter) wajib diisi." }, 400);
  try {
    const id = newId("usr");
    await c.env.DB.prepare("INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, b.data.email.toLowerCase(), b.data.name, await hashPassword(b.data.password), b.data.role, nowIso()).run();
    await c.env.DB.prepare("INSERT INTO audit_log (id, user_id, action, entity, entity_id, at) VALUES (?, ?, 'user.create', 'user', ?, ?)").bind(newId("aud"), c.get("user").id, id, nowIso()).run();
    return c.json({ id });
  } catch {
    return c.json({ error: "Email sudah terdaftar." }, 409);
  }
});

users.patch("/:id", async (c) => {
  const b = z.object({ role: z.enum(["admin", "facilitator"]).optional(), disabled: z.boolean().optional(), password: z.string().min(8).max(200).optional(), name: z.string().trim().min(1).max(100).optional() })
    .safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: "Data tidak valid." }, 400);
  const id = c.req.param("id");
  if (id === c.get("user").id && (b.data.disabled || (b.data.role && b.data.role !== "admin")))
    return c.json({ error: "Anda tidak dapat menonaktifkan atau menurunkan peran akun sendiri." }, 400);
  const stmts: D1PreparedStatement[] = [];
  if (b.data.role) stmts.push(c.env.DB.prepare("UPDATE users SET role = ? WHERE id = ?").bind(b.data.role, id));
  if (b.data.name) stmts.push(c.env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(b.data.name, id));
  if (b.data.disabled !== undefined) {
    stmts.push(c.env.DB.prepare("UPDATE users SET disabled_at = ? WHERE id = ?").bind(b.data.disabled ? nowIso() : null, id));
    if (b.data.disabled) stmts.push(c.env.DB.prepare("DELETE FROM auth_sessions WHERE user_id = ?").bind(id));
  }
  if (b.data.password) {
    stmts.push(c.env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(await hashPassword(b.data.password), id));
    stmts.push(c.env.DB.prepare("DELETE FROM auth_sessions WHERE user_id = ?").bind(id));
  }
  if (stmts.length) await c.env.DB.batch(stmts);
  return c.json({ ok: true });
});
