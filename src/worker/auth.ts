import type { Context, Next } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { AppEnv, AuthUser, Role } from "./env";
import { newId, nowIso, sha256Hex } from "./util";

// Workers cap PBKDF2 at 100,000 iterations.
export const PBKDF2_ITERATIONS = 100_000;
const SESSION_DAYS = 14;

const b64 = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf instanceof Uint8Array ? buf : new Uint8Array(buf))));
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
}

export async function hashPassword(password: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const bits = await derive(password, salt, iterations);
  return `pbkdf2$${iterations}$${b64(salt)}$${b64(bits)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iter, salt, hash] = stored.split("$");
  if (scheme !== "pbkdf2") return false;
  const bits = new Uint8Array(await derive(password, unb64(salt), Number(iter)));
  const expected = unb64(hash);
  if (bits.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < bits.length; i++) diff |= bits[i] ^ expected[i];
  return diff === 0;
}

export async function createSession(c: Context<AppEnv>, userId: string) {
  const token = b64(crypto.getRandomValues(new Uint8Array(32))).replace(/[+/=]/g, "x");
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  await c.env.DB.prepare("INSERT INTO auth_sessions (id, user_id, expires_at) VALUES (?, ?, ?)")
    .bind(await sha256Hex(token), userId, expires.toISOString())
    .run();
  const secure = new URL(c.req.url).protocol === "https:";
  setCookie(c, "sid", token, { httpOnly: true, secure, sameSite: "Lax", path: "/", expires });
}

export async function destroySession(c: Context<AppEnv>) {
  const token = getCookie(c, "sid");
  if (token) await c.env.DB.prepare("DELETE FROM auth_sessions WHERE id = ?").bind(await sha256Hex(token)).run();
  deleteCookie(c, "sid", { path: "/" });
}

export async function currentUser(c: Context<AppEnv>): Promise<AuthUser | null> {
  const token = getCookie(c, "sid");
  if (!token) return null;
  const row = await c.env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.role FROM auth_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.id = ? AND s.expires_at > ? AND u.disabled_at IS NULL`,
  )
    .bind(await sha256Hex(token), nowIso())
    .first<AuthUser>();
  return row ?? null;
}

export async function requireUser(c: Context<AppEnv>, next: Next) {
  const user = await currentUser(c);
  if (!user) return c.json({ error: "Perlu masuk terlebih dahulu." }, 401);
  c.set("user", user);
  await next();
}

export const requireRole = (...roles: Role[]) => async (c: Context<AppEnv>, next: Next) => {
  const user = c.get("user");
  if (!roles.includes(user.role)) return c.json({ error: "Anda tidak memiliki akses." }, 403);
  await next();
};

export { newId };
