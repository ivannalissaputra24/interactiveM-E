import { Hono } from "hono";
import type { Context, Next } from "hono";
import type { AppEnv } from "../env";
import { newId, nowIso, sha256Hex } from "../util";

/** Key management for the signed-in user (cookie auth). */
export const keys = new Hono<AppEnv>();

keys.get("/", async (c) => {
  const rows = await c.env.DB.prepare("SELECT id, name, prefix, created_at, last_used_at FROM api_keys WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC")
    .bind(c.get("user").id).all();
  return c.json({ keys: rows.results });
});

keys.post("/", async (c) => {
  const body: any = await c.req.json().catch(() => ({}));
  const name = String(body.name ?? "").trim();
  if (!name || name.length > 60) return c.json({ error: "Nama kunci wajib diisi, maksimal 60 karakter." }, 400);
  const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM api_keys WHERE user_id = ? AND revoked_at IS NULL").bind(c.get("user").id).first<{ n: number }>();
  if ((n?.n ?? 0) >= 10) return c.json({ error: "Maksimal 10 kunci aktif. Cabut kunci lama dahulu." }, 400);
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const secret = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  const key = `mne_${secret}`;
  const id = newId("key");
  await c.env.DB.prepare("INSERT INTO api_keys (id, user_id, name, prefix, key_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, c.get("user").id, name, key.slice(0, 10), await sha256Hex(key), nowIso()).run();
  return c.json({ id, name, key }); // the only time the full key is returned
});

keys.delete("/:id", async (c) => {
  const r = await c.env.DB.prepare("UPDATE api_keys SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL").bind(nowIso(), c.req.param("id"), c.get("user").id).run();
  return r.meta.changes ? c.json({ ok: true }) : c.json({ error: "Kunci tidak ditemukan." }, 404);
});

/** Bearer-key auth for /api/v1. The key acts with its owner's permissions but can only read. */
export async function requireApiKey(c: Context<AppEnv>, next: Next) {
  if (c.req.method !== "GET") return c.json({ error: "API ini hanya untuk membaca data (GET)." }, 405);
  const h = c.req.header("authorization") ?? "";
  const m = /^Bearer (mne_[0-9a-f]{48})$/.exec(h);
  if (!m) return c.json({ error: "Sertakan header Authorization: Bearer <kunci API>." }, 401);
  const row = await c.env.DB.prepare(
    `SELECT k.id, k.last_used_at, u.id AS uid, u.email, u.name, u.role, u.disabled_at FROM api_keys k JOIN users u ON u.id = k.user_id
     WHERE k.key_hash = ? AND k.revoked_at IS NULL`).bind(await sha256Hex(m[1])).first<any>();
  if (!row || row.disabled_at) return c.json({ error: "Kunci API tidak valid." }, 401);
  // Touch at most hourly to stay far below the D1 free write limit.
  if (!row.last_used_at || Date.now() - Date.parse(row.last_used_at) > 3600_000)
    c.executionCtx.waitUntil(c.env.DB.prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?").bind(nowIso(), row.id).run());
  c.set("user", { id: row.uid, email: row.email, name: row.name, role: row.role } as any);
  await next();
}
