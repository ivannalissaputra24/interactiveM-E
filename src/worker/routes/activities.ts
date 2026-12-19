import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { newId, nowIso } from "../util";
import { QUESTION_TYPES } from "../../shared/questions";
import { DEFAULT_GAMIFICATION } from "../../shared/messages";

export const activities = new Hono<AppEnv>();

/** Returns the activity row if the caller owns it (or is an admin). */
export async function getAccessibleActivity(c: any, id: string) {
  const user = c.get("user");
  const row = await c.env.DB.prepare("SELECT * FROM activities WHERE id = ?").bind(id).first();
  if (!row) return null;
  if (user.role !== "admin" && row.owner_id !== user.id) return null;
  return row as Record<string, any>;
}
async function roundActivity(c: any, roundId: string) {
  const r = await c.env.DB.prepare("SELECT activity_id FROM rounds WHERE id = ?").bind(roundId).first();
  if (!r) return null;
  return getAccessibleActivity(c, r.activity_id as string);
}

const activityInput = z.object({
  title: z.string().trim().min(1).max(200),
  activity_type: z.enum(["facilitation", "assessment", "game"]).default("facilitation"),
  description: z.string().max(2000).nullish(),
  category: z.string().max(100).nullish(),
  facilitator_name: z.string().max(200).nullish(),
  target_group: z.string().max(200).nullish(),
  planned_at: z.string().max(40).nullish(),
  duration_min: z.number().int().min(1).max(1440).nullish(),
  visibility: z.enum(["public", "private"]).default("private"),
  registration: z.enum(["none", "optional", "required"]).default("none"),
  identity_mode: z.enum(["anonymous", "nickname", "named"]).default("nickname"),
  settings: z.object({ gamification: z.object({
    enabled: z.boolean(), leaderboard: z.boolean(), timeBonus: z.boolean(), streaks: z.boolean(), feedback: z.boolean(),
  }), teams: z.array(z.string().trim().min(1).max(40)).max(12).default([]) }).default({ gamification: DEFAULT_GAMIFICATION, teams: [] }),
});

activities.get("/", async (c) => {
  const user = c.get("user");
  const where = user.role === "admin" ? "" : "AND a.owner_id = ?1";
  const stmt = c.env.DB.prepare(
    `SELECT a.id, a.title, a.category, a.activity_type, a.planned_at, a.created_at, a.identity_mode,
       (SELECT COUNT(*) FROM questions q JOIN rounds r ON r.id = q.round_id WHERE r.activity_id = a.id) AS question_count,
       (SELECT COUNT(*) FROM sessions s WHERE s.activity_id = a.id) AS session_count,
       (SELECT COUNT(*) FROM participants p WHERE p.activity_id = a.id) AS participant_count,
       (SELECT COUNT(*) FROM responses x JOIN sessions s ON s.id = x.session_id WHERE s.activity_id = a.id) AS response_count
     FROM activities a WHERE a.archived_at IS NULL ${where} ORDER BY a.created_at DESC`,
  );
  const res = user.role === "admin" ? await stmt.all() : await stmt.bind(user.id).all();
  return c.json({ activities: res.results });
});

activities.post("/", async (c) => {
  const parsed = activityInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Data aktivitas tidak valid. Judul wajib diisi." }, 400);
  const a = parsed.data, user = c.get("user"), id = newId("act"), now = nowIso();
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO activities (id, owner_id, title, description, category, activity_type, facilitator_name, target_group, planned_at, duration_min, visibility, registration, identity_mode, settings_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, user.id, a.title, a.description ?? null, a.category ?? null, a.activity_type, a.facilitator_name ?? user.name, a.target_group ?? null, a.planned_at ?? null, a.duration_min ?? null, a.visibility, a.registration, a.identity_mode, JSON.stringify(a.settings), now, now),
    c.env.DB.prepare("INSERT INTO rounds (id, activity_id, kind, title, position) VALUES (?, ?, 'standalone', 'Pertanyaan', 1)").bind(newId("rnd"), id),
  ]);
  return c.json({ id });
});

activities.get("/:id", async (c) => {
  const a = await getAccessibleActivity(c, c.req.param("id"));
  if (!a) return c.json({ error: "Aktivitas tidak ditemukan." }, 404);
  const rounds = (await c.env.DB.prepare("SELECT * FROM rounds WHERE activity_id = ? ORDER BY position").bind(a.id).all()).results;
  const qs = (await c.env.DB.prepare(
    "SELECT q.*, (SELECT COUNT(*) FROM responses x WHERE x.question_id = q.id) AS response_count FROM questions q JOIN rounds r ON r.id = q.round_id WHERE r.activity_id = ? ORDER BY q.position",
  ).bind(a.id).all()).results.map((q: any) => ({
    ...q, config: JSON.parse(q.config_json), correct: q.correct_json ? JSON.parse(q.correct_json) : null,
    required: !!q.required, shuffle: !!q.shuffle, anonymous: !!q.anonymous,
  }));
  const demographics = (await c.env.DB.prepare("SELECT * FROM demographic_fields WHERE activity_id = ? ORDER BY position").bind(a.id).all()).results
    .map((d: any) => ({ ...d, options: d.options_json ? JSON.parse(d.options_json) : [], required: !!d.required }));
  return c.json({ activity: { ...a, settings: JSON.parse(a.settings_json) }, rounds, questions: qs, demographics });
});

activities.patch("/:id", async (c) => {
  const a = await getAccessibleActivity(c, c.req.param("id"));
  if (!a) return c.json({ error: "Aktivitas tidak ditemukan." }, 404);
  const parsed = activityInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Data aktivitas tidak valid." }, 400);
  const x = parsed.data;
  await c.env.DB.prepare(
    `UPDATE activities SET title=?, description=?, category=?, activity_type=?, facilitator_name=?, target_group=?, planned_at=?, duration_min=?, visibility=?, registration=?, identity_mode=?, settings_json=?, updated_at=? WHERE id=?`,
  ).bind(x.title, x.description ?? null, x.category ?? null, x.activity_type, x.facilitator_name ?? null, x.target_group ?? null, x.planned_at ?? null, x.duration_min ?? null, x.visibility, x.registration, x.identity_mode, JSON.stringify(x.settings), nowIso(), a.id).run();
  return c.json({ ok: true });
});

// Archive instead of delete: collected data must never disappear by accident.
activities.delete("/:id", async (c) => {
  const a = await getAccessibleActivity(c, c.req.param("id"));
  if (!a) return c.json({ error: "Aktivitas tidak ditemukan." }, 404);
  await c.env.DB.prepare("UPDATE activities SET archived_at = ? WHERE id = ?").bind(nowIso(), a.id).run();
  return c.json({ ok: true });
});

async function copyQuestions(c: any, fromRound: string, toRound: string, linkSource: boolean) {
  const qs = (await c.env.DB.prepare("SELECT * FROM questions WHERE round_id = ? ORDER BY position").bind(fromRound).all()).results as any[];
  return qs.map((q) =>
    c.env.DB.prepare(
      `INSERT INTO questions (id, round_id, position, type, prompt, config_json, correct_json, points, time_limit_s, required, shuffle, anonymous, max_responses, explanation, media_url, source_question_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(newId("qst"), toRound, q.position, q.type, q.prompt, q.config_json, q.correct_json, q.points, q.time_limit_s, q.required, q.shuffle, q.anonymous, q.max_responses, q.explanation, q.media_url, linkSource ? (q.source_question_id ?? q.id) : null),
  );
}

activities.post("/:id/duplicate", async (c) => {
  const a = await getAccessibleActivity(c, c.req.param("id"));
  if (!a) return c.json({ error: "Aktivitas tidak ditemukan." }, 404);
  const user = c.get("user"), id = newId("act"), now = nowIso();
  const stmts: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `INSERT INTO activities (id, owner_id, title, description, category, activity_type, facilitator_name, target_group, planned_at, duration_min, visibility, registration, identity_mode, settings_json, created_at, updated_at)
       SELECT ?, ?, title || ' (salinan)', description, category, activity_type, facilitator_name, target_group, NULL, duration_min, visibility, registration, identity_mode, settings_json, ?, ? FROM activities WHERE id = ?`,
    ).bind(id, user.id, now, now, a.id),
  ];
  const rounds = (await c.env.DB.prepare("SELECT * FROM rounds WHERE activity_id = ? ORDER BY position").bind(a.id).all()).results as any[];
  for (const r of rounds) {
    const nr = newId("rnd");
    stmts.push(c.env.DB.prepare("INSERT INTO rounds (id, activity_id, kind, title, position) VALUES (?, ?, ?, ?, ?)").bind(nr, id, r.kind, r.title, r.position));
    stmts.push(...(await copyQuestions(c, r.id, nr, false)));
  }
  const ds = (await c.env.DB.prepare("SELECT * FROM demographic_fields WHERE activity_id = ?").bind(a.id).all()).results as any[];
  for (const d of ds) stmts.push(c.env.DB.prepare("INSERT INTO demographic_fields (id, activity_id, key, label, kind, options_json, required, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(newId("dem"), id, d.key, d.label, d.kind, d.options_json, d.required, d.position));
  await c.env.DB.batch(stmts);
  return c.json({ id });
});

// ---- Rounds -------------------------------------------------------------------
activities.post("/:id/rounds", async (c) => {
  const a = await getAccessibleActivity(c, c.req.param("id"));
  if (!a) return c.json({ error: "Aktivitas tidak ditemukan." }, 404);
  const b = z.object({ kind: z.enum(["standalone", "pre", "post", "followup"]), title: z.string().trim().min(1).max(120), copyFromRoundId: z.string().nullish() })
    .safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: "Data putaran tidak valid." }, 400);
  const pos = ((await c.env.DB.prepare("SELECT COALESCE(MAX(position),0) AS m FROM rounds WHERE activity_id = ?").bind(a.id).first<{ m: number }>())?.m ?? 0) + 1;
  const id = newId("rnd");
  const stmts = [c.env.DB.prepare("INSERT INTO rounds (id, activity_id, kind, title, position) VALUES (?, ?, ?, ?, ?)").bind(id, a.id, b.data.kind, b.data.title, pos)];
  if (b.data.copyFromRoundId) {
    const src = await roundActivity(c, b.data.copyFromRoundId);
    if (!src || src.id !== a.id) return c.json({ error: "Putaran sumber tidak valid." }, 400);
    stmts.push(...(await copyQuestions(c, b.data.copyFromRoundId, id, true)));
  }
  await c.env.DB.batch(stmts);
  return c.json({ id });
});

export const rounds = new Hono<AppEnv>();

rounds.patch("/:id", async (c) => {
  const a = await roundActivity(c, c.req.param("id"));
  if (!a) return c.json({ error: "Putaran tidak ditemukan." }, 404);
  const b = z.object({ kind: z.enum(["standalone", "pre", "post", "followup"]), title: z.string().trim().min(1).max(120) }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: "Data putaran tidak valid." }, 400);
  await c.env.DB.prepare("UPDATE rounds SET kind = ?, title = ? WHERE id = ?").bind(b.data.kind, b.data.title, c.req.param("id")).run();
  return c.json({ ok: true });
});

rounds.delete("/:id", async (c) => {
  const a = await roundActivity(c, c.req.param("id"));
  if (!a) return c.json({ error: "Putaran tidak ditemukan." }, 404);
  const used = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM sessions WHERE round_id = ?").bind(c.req.param("id")).first<{ n: number }>();
  if ((used?.n ?? 0) > 0) return c.json({ error: "Putaran ini sudah dipakai dalam sesi dan tidak dapat dihapus." }, 409);
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM questions WHERE round_id = ?").bind(c.req.param("id")),
    c.env.DB.prepare("DELETE FROM rounds WHERE id = ?").bind(c.req.param("id")),
  ]);
  return c.json({ ok: true });
});

const questionInput = z.object({
  id: z.string().optional(),
  type: z.enum(QUESTION_TYPES),
  prompt: z.string().trim().min(1).max(1000),
  config: z.object({
    options: z.array(z.string().trim().min(1).max(300)).max(12).optional(),
    scaleMin: z.number().int().optional(), scaleMax: z.number().int().optional(),
    labels: z.array(z.string().max(100)).optional(), maxLength: z.number().int().min(1).max(5000).optional(),
    center: z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]).optional(),
    zoom: z.number().int().min(1).max(18).optional(),
    images: z.array(z.string().url().max(500)).max(12).optional(),
    optionIcons: z.array(z.string().max(16)).max(12).optional(),
    pairs: z.array(z.object({ left: z.string().trim().min(1).max(200), right: z.string().trim().min(1).max(200) })).max(10).optional(),
  }).default({}),
  correct: z.any().nullish(),
  points: z.number().int().min(0).max(10000).default(0),
  time_limit_s: z.number().int().min(5).max(3600).nullish(),
  required: z.boolean().default(true),
  shuffle: z.boolean().default(false),
  anonymous: z.boolean().default(false),
  max_responses: z.number().int().min(1).max(20).default(1),
  explanation: z.string().max(1000).nullish(),
  media_url: z.string().url().max(500).nullish().or(z.literal("")),
});

function checkQuestion(q: z.infer<typeof questionInput>): string | null {
  const n = q.config.options?.length ?? 0;
  if (["mcq", "image", "multi", "ranking"].includes(q.type) && n < 2) return `Pertanyaan "${q.prompt.slice(0, 40)}" memerlukan minimal 2 pilihan.`;
  if (q.type === "image" && !(q.config.images?.length === n && q.config.images.every((u: string) => /^https?:\/\//.test(u)))) return "Setiap pilihan gambar memerlukan alamat gambar yang valid.";
  if (q.type === "pin" && !q.media_url) return "Pertanyaan pin memerlukan alamat gambar.";
  if ((q.type === "mcq" || q.type === "image") && q.correct != null && !(Number.isInteger(q.correct) && q.correct >= 0 && q.correct < n)) return "Jawaban benar tidak valid.";
  if (q.type === "multi" && q.correct != null && !(Array.isArray(q.correct) && q.correct.every((i: any) => Number.isInteger(i) && i >= 0 && i < n))) return "Jawaban benar tidak valid.";
  if (q.type === "ranking" && q.correct != null && !(Array.isArray(q.correct) && q.correct.length === n)) return "Urutan benar tidak valid.";
  if (q.type === "short" && q.correct != null && !(Array.isArray(q.correct) && q.correct.every((s: any) => typeof s === "string"))) return "Jawaban benar tidak valid.";
  if (q.type === "fib") {
    const n = q.prompt.split("___").length - 1;
    if (n < 1) return "Isian rumpang memerlukan minimal satu bagian kosong. Tulis ___ (tiga garis bawah) pada kalimat.";
    if (!(Array.isArray(q.correct) && q.correct.length === n && q.correct.every((x: any) => Array.isArray(x) && x.length > 0 && x.every((s: any) => typeof s === "string" && s.trim())))) return "Isi jawaban yang diterima untuk setiap bagian kosong.";
  }
  if (q.type === "match" && (q.config.pairs?.length ?? 0) < 2) return "Mencocokkan memerlukan minimal 2 pasangan.";
  if (q.type === "tf" && q.correct != null && typeof q.correct !== "boolean") return "Jawaban benar tidak valid.";
  if ((q.type === "likert" || q.type === "rating") && (q.config.scaleMax ?? 5) <= (q.config.scaleMin ?? 1)) return "Skala tidak valid.";
  return null;
}

rounds.put("/:id/questions", async (c) => {
  const roundId = c.req.param("id");
  const a = await roundActivity(c, roundId);
  if (!a) return c.json({ error: "Putaran tidak ditemukan." }, 404);
  const body = z.object({ questions: z.array(questionInput).max(200) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "Data pertanyaan tidak valid." }, 400);
  for (const q of body.data.questions) { const err = checkQuestion(q); if (err) return c.json({ error: err }, 400); }

  const existing = (await c.env.DB.prepare(
    "SELECT q.id, q.type, (SELECT COUNT(*) FROM responses x WHERE x.question_id = q.id) AS rc FROM questions q WHERE q.round_id = ?",
  ).bind(roundId).all()).results as { id: string; type: string; rc: number }[];
  const byId = new Map(existing.map((e) => [e.id, e]));
  const keep = new Set(body.data.questions.map((q) => q.id).filter(Boolean));
  const removed = existing.filter((e) => !keep.has(e.id));
  if (removed.some((r) => r.rc > 0)) return c.json({ error: "Pertanyaan yang sudah memiliki jawaban tidak dapat dihapus." }, 409);
  for (const q of body.data.questions) {
    const e = q.id ? byId.get(q.id) : undefined;
    if (e && e.rc > 0 && e.type !== q.type) return c.json({ error: "Tipe pertanyaan yang sudah memiliki jawaban tidak dapat diubah." }, 409);
  }

  const stmts: D1PreparedStatement[] = removed.map((r) => c.env.DB.prepare("DELETE FROM questions WHERE id = ?").bind(r.id));
  const ids: string[] = [];
  body.data.questions.forEach((q, i) => {
    const id = q.id && byId.has(q.id) ? q.id : newId("qst");
    ids.push(id);
    const vals = [q.type, q.prompt, JSON.stringify(q.config), q.correct == null ? null : JSON.stringify(q.correct), q.points, q.time_limit_s ?? null, q.required ? 1 : 0, q.shuffle ? 1 : 0, q.anonymous ? 1 : 0, q.max_responses, q.explanation ?? null, q.media_url || null];
    if (byId.has(id)) {
      stmts.push(c.env.DB.prepare("UPDATE questions SET position=?, type=?, prompt=?, config_json=?, correct_json=?, points=?, time_limit_s=?, required=?, shuffle=?, anonymous=?, max_responses=?, explanation=?, media_url=? WHERE id=?").bind(i + 1, ...vals, id));
    } else {
      stmts.push(c.env.DB.prepare("INSERT INTO questions (id, round_id, position, type, prompt, config_json, correct_json, points, time_limit_s, required, shuffle, anonymous, max_responses, explanation, media_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(id, roundId, i + 1, ...vals));
    }
  });
  if (stmts.length) await c.env.DB.batch(stmts);
  return c.json({ ids });
});

// ---- Demographic fields ------------------------------------------------------
const demoInput = z.object({ fields: z.array(z.object({
  id: z.string().optional(), key: z.string().trim().min(1).max(40).regex(/^[a-z0-9_]+$/),
  label: z.string().trim().min(1).max(100), kind: z.enum(["select", "text", "number"]),
  options: z.array(z.string().trim().min(1).max(100)).max(30).default([]), required: z.boolean().default(false),
})).max(15) });

activities.put("/:id/demographics", async (c) => {
  const a = await getAccessibleActivity(c, c.req.param("id"));
  if (!a) return c.json({ error: "Aktivitas tidak ditemukan." }, 404);
  const b = demoInput.safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: "Data demografi tidak valid. Kunci hanya boleh huruf kecil, angka, dan garis bawah." }, 400);
  const existing = (await c.env.DB.prepare("SELECT id, (SELECT COUNT(*) FROM participant_attributes pa WHERE pa.field_id = d.id) AS n FROM demographic_fields d WHERE activity_id = ?").bind(a.id).all()).results as { id: string; n: number }[];
  const keep = new Set(b.data.fields.map((f) => f.id));
  const removed = existing.filter((e) => !keep.has(e.id));
  if (removed.some((r) => r.n > 0)) return c.json({ error: "Kolom demografi yang sudah terisi tidak dapat dihapus." }, 409);
  const have = new Set(existing.map((e) => e.id));
  const stmts: D1PreparedStatement[] = removed.map((r) => c.env.DB.prepare("DELETE FROM demographic_fields WHERE id = ?").bind(r.id));
  b.data.fields.forEach((f, i) => {
    const opts = JSON.stringify(f.options);
    if (f.id && have.has(f.id)) stmts.push(c.env.DB.prepare("UPDATE demographic_fields SET key=?, label=?, kind=?, options_json=?, required=?, position=? WHERE id=?").bind(f.key, f.label, f.kind, opts, f.required ? 1 : 0, i + 1, f.id));
    else stmts.push(c.env.DB.prepare("INSERT INTO demographic_fields (id, activity_id, key, label, kind, options_json, required, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(newId("dem"), a.id, f.key, f.label, f.kind, opts, f.required ? 1 : 0, i + 1));
  });
  if (stmts.length) await c.env.DB.batch(stmts);
  return c.json({ ok: true });
});
