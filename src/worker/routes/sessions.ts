import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { currentUser, requireUser } from "../auth";
import { newId, newJoinCode, nowIso, sha256Hex } from "../util";
import { getAccessibleActivity } from "./activities";
import { parseSettings } from "../../shared/messages";

// ---- Facilitator: sessions ----------------------------------------------------
export const sessions = new Hono<AppEnv>();
sessions.use("*", requireUser);

sessions.post("/activity/:id", async (c) => {
  const a = await getAccessibleActivity(c, c.req.param("id"));
  if (!a) return c.json({ error: "Aktivitas tidak ditemukan." }, 404);
  const b = z.object({ roundId: z.string(), mode: z.enum(["live", "survey"]).default("live"), experienceMode: z.enum(["fgd", "game"]).optional() }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: "Pilih putaran terlebih dahulu." }, 400);
  const r = await c.env.DB.prepare("SELECT id, (SELECT COUNT(*) FROM questions WHERE round_id = rounds.id) AS n FROM rounds WHERE id = ? AND activity_id = ?").bind(b.data.roundId, a.id).first<{ id: string; n: number }>();
  if (!r) return c.json({ error: "Putaran tidak ditemukan." }, 404);
  if (r.n === 0) return c.json({ error: "Putaran ini belum memiliki pertanyaan." }, 400);
  const experienceMode = a.activity_type === "game" ? "game" : "fgd";
  if (a.activity_type === "game" && b.data.mode === "survey") return c.json({ error: "Mode survei mandiri tidak tersedia untuk aktivitas games." }, 400);
  if (a.activity_type !== "facilitation" && b.data.mode === "survey") return c.json({ error: "Mode mandiri hanya tersedia untuk aktivitas fasilitasi." }, 400);
  const id = newId("ses");
  for (let i = 0; i < 5; i++) {
    const code = newJoinCode();
    try {
      await c.env.DB.prepare("INSERT INTO sessions (id, activity_id, round_id, join_code, status, mode, experience_mode, started_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(id, a.id, b.data.roundId, code, b.data.mode === "survey" ? "live" : "lobby", b.data.mode, experienceMode, b.data.mode === "survey" ? nowIso() : null, c.get("user").id).run();
      return c.json({ id, code });
    } catch { /* code collision, retry */ }
  }
  return c.json({ error: "Gagal membuat kode sesi. Coba lagi." }, 500);
});

sessions.get("/activity/:id", async (c) => {
  const a = await getAccessibleActivity(c, c.req.param("id"));
  if (!a) return c.json({ error: "Aktivitas tidak ditemukan." }, 404);
  const res = await c.env.DB.prepare(
    `SELECT s.id, s.join_code, s.status, s.mode, s.experience_mode, s.started_at, s.ended_at, r.title AS round_title, r.kind AS round_kind,
       (SELECT COUNT(*) FROM session_participants sp WHERE sp.session_id = s.id) AS participants,
       (SELECT COUNT(*) FROM responses x WHERE x.session_id = s.id) AS responses
     FROM sessions s JOIN rounds r ON r.id = s.round_id WHERE s.activity_id = ? ORDER BY s.rowid DESC`,
  ).bind(a.id).all();
  return c.json({ sessions: res.results });
});

sessions.get("/:id", async (c) => {
  const s = await c.env.DB.prepare("SELECT * FROM sessions WHERE id = ?").bind(c.req.param("id")).first<any>();
  if (!s) return c.json({ error: "Sesi tidak ditemukan." }, 404);
  const a = await getAccessibleActivity(c, s.activity_id);
  if (!a) return c.json({ error: "Sesi tidak ditemukan." }, 404);
  return c.json({ session: s, activity: { id: a.id, title: a.title } });
});

// ---- Public: join -------------------------------------------------------------
export const join = new Hono<AppEnv>();

join.get("/:code", async (c) => {
  const s = await c.env.DB.prepare(
    `SELECT s.id, s.status, a.id AS activity_id, a.title, a.identity_mode, a.description, a.settings_json FROM sessions s JOIN activities a ON a.id = s.activity_id WHERE s.join_code = ?`,
  ).bind(c.req.param("code").toUpperCase()).first<any>();
  if (!s) return c.json({ error: "Kode sesi tidak ditemukan." }, 404);
  const demo = (await c.env.DB.prepare("SELECT id, key, label, kind, options_json, required FROM demographic_fields WHERE activity_id = ? ORDER BY position").bind(s.activity_id).all()).results
    .map((d: any) => ({ id: d.id, key: d.key, label: d.label, kind: d.kind, options: d.options_json ? JSON.parse(d.options_json) : [], required: !!d.required }));
  return c.json({ sessionId: s.id, activityId: s.activity_id, status: s.status, title: s.title, description: s.description, identityMode: s.identity_mode, demographics: demo, teams: parseSettings(s.settings_json).teams });
});

join.post("/:code", async (c) => {
  const s = await c.env.DB.prepare(
    "SELECT s.id, s.status, a.id AS activity_id, a.identity_mode, a.settings_json FROM sessions s JOIN activities a ON a.id = s.activity_id WHERE s.join_code = ?",
  ).bind(c.req.param("code").toUpperCase()).first<any>();
  if (!s) return c.json({ error: "Kode sesi tidak ditemukan." }, 404);
  if (s.status === "ended") return c.json({ error: "Sesi ini sudah berakhir." }, 410);
  const b = z.object({
    nickname: z.string().trim().max(40).optional(), fullName: z.string().trim().max(120).optional(),
    attributes: z.record(z.string(), z.string().max(200)).default({}), ptoken: z.string().max(100).optional(), team: z.string().trim().max(40).optional(),
  }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: "Data tidak valid." }, 400);

  const teamNames = parseSettings(s.settings_json).teams;
  const team = b.data.team ?? "";
  if (teamNames.length && !teamNames.includes(team)) return c.json({ error: "Pilih tim Anda." }, 400);

  const demo = (await c.env.DB.prepare("SELECT id, label, kind, options_json, required FROM demographic_fields WHERE activity_id = ?").bind(s.activity_id).all()).results as any[];
  for (const d of demo) {
    const v = (b.data.attributes[d.id] ?? "").trim();
    if (d.required && !v) return c.json({ error: `"${d.label}" wajib diisi.` }, 400);
    if (v && d.kind === "select" && !(JSON.parse(d.options_json ?? "[]") as string[]).includes(v)) return c.json({ error: `Pilihan "${d.label}" tidak valid.` }, 400);
    if (v && d.kind === "number" && Number.isNaN(Number(v))) return c.json({ error: `"${d.label}" harus berupa angka.` }, 400);
  }

  // Returning device: same token = same participant (links pre-test and post-test).
  let participant: { id: string; nickname: string } | null = null;
  let ptoken = b.data.ptoken;
  if (ptoken) {
    participant = await c.env.DB.prepare("SELECT id, nickname FROM participants WHERE device_hash = ? AND activity_id = ?").bind(await sha256Hex(ptoken), s.activity_id).first();
  }

  let display = s.identity_mode === "named" ? (b.data.fullName || "") : s.identity_mode === "nickname" ? (b.data.nickname || "") : "";
  if (s.identity_mode !== "anonymous" && !display) return c.json({ error: s.identity_mode === "named" ? "Nama lengkap wajib diisi." : "Nama panggilan wajib diisi." }, 400);

  if (!participant) {
    const n = (await c.env.DB.prepare("SELECT COUNT(*) AS n FROM session_participants WHERE session_id = ?").bind(s.id).first<{ n: number }>())?.n ?? 0;
    if (s.identity_mode === "anonymous") display = `Peserta ${n + 1}`;
    const taken = await c.env.DB.prepare("SELECT 1 FROM session_participants sp JOIN participants p ON p.id = sp.participant_id WHERE sp.session_id = ? AND lower(p.nickname) = lower(?)").bind(s.id, display).first();
    if (taken) return c.json({ error: "Nama ini sudah dipakai peserta lain di sesi ini. Gunakan nama lain." }, 409);
    ptoken = crypto.randomUUID() + crypto.randomUUID();
    const pid = newId("prt");
    participant = { id: pid, nickname: display };
    await c.env.DB.prepare("INSERT INTO participants (id, activity_id, nickname, full_name, device_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(pid, s.activity_id, display, s.identity_mode === "named" ? display : null, await sha256Hex(ptoken!), nowIso()).run();
  }
  let teamId: string | null = null;
  if (teamNames.length) {
    const t = await c.env.DB.prepare("SELECT id FROM teams WHERE session_id = ? AND name = ?").bind(s.id, team).first<{ id: string }>();
    teamId = t?.id ?? newId("tim");
    if (!t) await c.env.DB.prepare("INSERT INTO teams (id, session_id, name) VALUES (?, ?, ?)").bind(teamId, s.id, team).run();
  }
  const stmts = [
    c.env.DB.prepare("INSERT OR IGNORE INTO session_participants (session_id, participant_id, team_id, joined_at) VALUES (?, ?, ?, ?)").bind(s.id, participant.id, teamId, nowIso()),
    ...Object.entries(b.data.attributes).filter(([id, v]) => v.trim() && demo.some((d) => d.id === id)).map(([id, v]) =>
      c.env.DB.prepare("INSERT INTO participant_attributes (participant_id, field_id, value) VALUES (?, ?, ?) ON CONFLICT(participant_id, field_id) DO UPDATE SET value = excluded.value").bind(participant!.id, id, v.trim())),
  ];
  await c.env.DB.batch(stmts);
  return c.json({ participantId: participant.id, ptoken, name: participant.nickname, sessionId: s.id });
});

// ---- WebSocket entry (host or participant) -------------------------------------
export const ws = new Hono<AppEnv>();

ws.get("/:code", async (c) => {
  if (c.req.header("Upgrade") !== "websocket") return c.text("Expected WebSocket", 426);
  const s = await c.env.DB.prepare("SELECT s.id, s.activity_id, s.created_by FROM sessions s WHERE s.join_code = ?").bind(c.req.param("code").toUpperCase()).first<any>();
  if (!s) return c.text("Sesi tidak ditemukan", 404);
  const role = c.req.query("role") === "host" ? "host" : "participant";
  const headers = new Headers({ Upgrade: "websocket", "x-session-id": s.id, "x-role": role });
  if (role === "host") {
    const user = await currentUser(c);
    if (!user) return c.text("Perlu masuk", 401);
    if (user.role !== "admin" && user.id !== s.created_by) {
      c.set("user", user);
      const a = await getAccessibleActivity(c, s.activity_id);
      if (!a) return c.text("Tidak memiliki akses", 403);
    }
  } else {
    const pid = c.req.query("pid"), ptoken = c.req.query("token");
    if (!pid || !ptoken) return c.text("Data peserta tidak lengkap", 400);
    const p = await c.env.DB.prepare(
      `SELECT p.nickname, t.name AS team FROM participants p JOIN session_participants sp ON sp.participant_id = p.id
       LEFT JOIN teams t ON t.id = sp.team_id
       WHERE p.id = ? AND p.device_hash = ? AND sp.session_id = ?`,
    ).bind(pid, await sha256Hex(ptoken), s.id).first<{ nickname: string; team: string | null }>();
    if (!p) return c.text("Peserta tidak dikenali", 403);
    headers.set("x-pid", pid);
    headers.set("x-pname", encodeURIComponent(p.nickname));
    if (p.team) headers.set("x-pteam", encodeURIComponent(p.team));
  }
  const stub = c.env.SESSION_ROOM.get(c.env.SESSION_ROOM.idFromName(s.id));
  return stub.fetch(new Request("https://room/ws", { headers }));
});
