const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Time-sortable id with a readable prefix, e.g. act_01H... (ULID-style, 26 chars). */
export function newId(prefix: string): string {
  let t = Date.now();
  let time = "";
  for (let i = 0; i < 10; i++) {
    time = ALPHABET[t % 32] + time;
    t = Math.floor(t / 32);
  }
  const rnd = crypto.getRandomValues(new Uint8Array(16));
  let rand = "";
  for (const b of rnd) rand += ALPHABET[b % 32];
  return `${prefix}_${time}${rand}`;
}

export const nowIso = () => new Date().toISOString();

/** Join codes avoid look-alike characters (0/O, 1/I). */
export function newJoinCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const rnd = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(rnd, (b) => chars[b % chars.length]).join("");
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}
