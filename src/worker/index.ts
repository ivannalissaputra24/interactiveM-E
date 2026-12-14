import { keys, requireApiKey } from "./routes/keys";
import { Hono } from "hono";
import type { AppEnv } from "./env";
import { createSession, currentUser, destroySession, hashPassword, requireUser, verifyPassword } from "./auth";
import { newId, nowIso } from "./util";
import { SessionRoom } from "./SessionRoom";
import { activities, rounds } from "./routes/activities";
import { join, sessions, ws } from "./routes/sessions";
import { data, users } from "./routes/data";

export { SessionRoom };

const app = new Hono<AppEnv>();

app.get("/api/health", (c) => c.json({ ok: true, time: nowIso() }));

// ---- Auth -----------------------------------------------------------------
app.get("/api/auth/status", async (c) => {
  const row = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users").first<{ n: number }>();
  const user = await currentUser(c);
  return c.json({ needsSetup: (row?.n ?? 0) === 0, user });
});

// First-run only: creates the initial administrator.
app.post("/api/auth/setup", async (c) => {
  const row = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users").first<{ n: number }>();
  if ((row?.n ?? 0) > 0) return c.json({ error: "Pengaturan awal sudah dilakukan." }, 409);
  const body = await c.req.json<{ email?: string; name?: string; password?: string }>().catch(() => ({}));
  const { email, name, password } = body as { email?: string; name?: string; password?: string };
  if (!email || !name || !password || password.length < 8)
    return c.json({ error: "Nama, email, dan kata sandi (minimal 8 karakter) wajib diisi." }, 400);
  const id = newId("usr");
  await c.env.DB.prepare(
    "INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'admin', ?)",
  )
    .bind(id, email.trim().toLowerCase(), name.trim(), await hashPassword(password), nowIso())
    .run();
  await createSession(c, id);
  return c.json({ ok: true });
});

app.post("/api/auth/login", async (c) => {
  const { email, password } = await c.req.json<{ email?: string; password?: string }>().catch(() => ({}) as any);
  if (!email || !password) return c.json({ error: "Email dan kata sandi wajib diisi." }, 400);
  const u = await c.env.DB.prepare("SELECT id, password_hash FROM users WHERE email = ? AND disabled_at IS NULL")
    .bind(String(email).trim().toLowerCase())
    .first<{ id: string; password_hash: string }>();
  if (!u || !(await verifyPassword(password, u.password_hash)))
    return c.json({ error: "Email atau kata sandi salah." }, 401);
  await createSession(c, u.id);
  return c.json({ ok: true });
});

app.post("/api/auth/logout", async (c) => {
  await destroySession(c);
  return c.json({ ok: true });
});

app.get("/api/me", requireUser, (c) => c.json({ user: c.get("user") }));

// ---- Protected API -------------------------------------------------------------
app.use("/api/activities/*", requireUser);
app.use("/api/activities", requireUser);
app.use("/api/rounds/*", requireUser);
app.use("/api/responses/*", requireUser);
app.use("/api/dashboard", requireUser);
app.use("/api/users/*", requireUser);
app.use("/api/users", requireUser);
app.route("/api/activities", activities);
app.route("/api/rounds", rounds);
app.route("/api/sessions", sessions);
app.route("/api/users", users);
app.route("/api", data);
// Account-scoped API key management (cookie auth) and the read-only key-authenticated API.
app.use("/api/keys/*", requireUser);
app.use("/api/keys", requireUser);
app.route("/api/keys", keys);
app.use("/api/v1/*", requireApiKey);
app.route("/api/v1/activities", activities);
app.route("/api/v1", data);
// ---- Public (participants) -----------------------------------------------------
app.route("/api/join", join);
app.route("/api/ws", ws);

app.onError((e, c) => {
  console.error(e);
  return c.json({ error: "Terjadi kesalahan pada server." }, 500);
});

export default app;
