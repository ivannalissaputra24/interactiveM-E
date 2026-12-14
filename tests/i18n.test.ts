import { describe, expect, it } from "vitest";
import { EN } from "../src/web/lib/i18n";

describe("terjemahan peserta", () => {
  it("setiap terjemahan memakai placeholder yang sama dengan teks Indonesia", () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(",");
    for (const [id, en] of Object.entries(EN)) expect(ph(en), id).toBe(ph(id));
  });
  it("tidak ada terjemahan kosong", () => {
    for (const [id, en] of Object.entries(EN)) expect(en.trim().length, id).toBeGreaterThan(0);
  });
});
