import type { Question, QuestionType } from "../../shared/questions";
import { QUESTION_TYPES, blankCount } from "../../shared/questions";
import { Button, Field, Input, Select, Textarea, Toggle } from "../components/ui";
import { LIKERT_DEFAULT, TYPE_INFO } from "../lib/id";

export type Draft = Omit<Question, "round_id" | "position" | "source_question_id" | "id"> & { id?: string; locked?: boolean; source_question_id?: string | null };

export function blankQuestion(type: QuestionType): Draft {
  const base: Draft = { type, prompt: "", config: {}, correct: null, points: 0, time_limit_s: null, required: true, shuffle: false, anonymous: false, max_responses: 1, explanation: null, media_url: null };
  switch (type) {
    case "mcq": return { ...base, config: { options: ["", ""] }, points: 100, time_limit_s: 30 };
    case "multi": return { ...base, config: { options: ["", "", ""] }, correct: [], points: 100, time_limit_s: 30 };
    case "tf": return { ...base, correct: true, points: 100, time_limit_s: 20 };
    case "short": return { ...base, correct: [], points: 100, time_limit_s: 40 };
    case "fib": return { ...base, prompt: "Ibu kota Indonesia adalah ___.", correct: [[""]], points: 100, time_limit_s: 40 };
    case "image": return { ...base, config: { options: ["", ""], images: ["", ""] }, points: 100, time_limit_s: 30 };
    case "pin": return { ...base, anonymous: true };
    case "geo": return { ...base, anonymous: true };
    case "qna": return { ...base, max_responses: 3 };
    case "match": return { ...base, config: { pairs: [{ left: "", right: "" }, { left: "", right: "" }] }, correct: [0, 1], points: 100, time_limit_s: 60 };
    case "ranking": return { ...base, config: { options: ["", "", ""] } };
    case "likert": return { ...base, config: { scaleMin: 1, scaleMax: 5, labels: LIKERT_DEFAULT }, anonymous: true };
    case "rating": return { ...base, config: { scaleMin: 1, scaleMax: 5 }, anonymous: true };
    case "wordcloud": return { ...base, max_responses: 3 };
    default: return base;
  }
}

export function QuestionEditor({ q, onChange, onRemove, onMove, index, count }: { q: Draft; onChange: (q: Draft) => void; onRemove: () => void; onMove: (d: number) => void; index: number; count: number }) {
  const set = (p: Partial<Draft>) => onChange({ ...q, ...p });
  const cfg = (p: Partial<Draft["config"]>) => set({ config: { ...q.config, ...p } });
  const opts = q.config.options ?? [];
  const icons = q.config.optionIcons ?? [];
  const setOpt = (i: number, v: string) => cfg({ options: opts.map((o, j) => (j === i ? v : o)) });
  const scorable = ["mcq", "image", "multi", "tf", "short", "ranking", "fib", "match"].includes(q.type);
  const rankKey = q.type === "ranking" && Array.isArray(q.correct);

  const changeType = (t: QuestionType) => { const b = blankQuestion(t); onChange({ ...b, id: q.id, prompt: q.prompt, explanation: q.explanation, media_url: q.media_url }); };

  return (
    <div className="rounded-2xl border border-line bg-white p-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-batik text-sm font-extrabold text-white">{index + 1}</span>
        <Select value={q.type} disabled={q.locked} onChange={(e) => changeType(e.target.value as QuestionType)} className="!w-auto" aria-label="Tipe pertanyaan">
          {["Pengetahuan", "Opini", "Partisipatif"].map((g) => <optgroup key={g} label={g}>{QUESTION_TYPES.filter((t) => TYPE_INFO[t].group === g).map((t) => <option key={t} value={t}>{TYPE_INFO[t].label}</option>)}</optgroup>)}
        </Select>
        {q.locked && <span className="text-xs text-muted">Sudah ada jawaban, tipe terkunci</span>}
        <div className="ml-auto flex gap-1">
          <Button variant="ghost" size="sm" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Pindah ke atas">Naik</Button>
          <Button variant="ghost" size="sm" disabled={index === count - 1} onClick={() => onMove(1)} aria-label="Pindah ke bawah">Turun</Button>
          <Button variant="danger" size="sm" disabled={q.locked} onClick={onRemove}>Hapus</Button>
        </div>
      </div>

      <div className="space-y-4">
        <Field label="Pertanyaan"><Textarea rows={2} value={q.prompt} onChange={(e) => { const prompt = e.target.value; if (q.type === "fib") { const n = blankCount(prompt); const old = (q.correct as string[][] | null) ?? []; set({ prompt, correct: Array.from({ length: n }, (_, i) => old[i] ?? [""]) }); } else set({ prompt }); }} placeholder={q.type === "fib" ? "Tulis kalimat. Tandai bagian kosong dengan ___ (tiga garis bawah)" : "Tulis pertanyaan"} /></Field>

        {["mcq", "image", "multi", "ranking"].includes(q.type) && (
          <div>
            <p className="mb-1 text-sm font-semibold">{q.type === "ranking" ? "Pilihan (urutan di sini adalah urutan yang benar jika dinilai)" : "Pilihan jawaban"}</p>
            <ul className="space-y-2">
              {opts.map((o, i) => (
                <li key={i} className="flex items-center gap-2">
                  {(q.type === "mcq" || q.type === "image") && <input type="checkbox" checked={q.correct === i} onChange={(e) => set({ correct: e.target.checked ? i : null })} aria-label={`Jawaban benar: ${o || i + 1}`} className="h-5 w-5 accent-[#178a67]" />}
                  {q.type === "multi" && <input type="checkbox" checked={(q.correct as number[] | null)?.includes(i) ?? false} onChange={(e) => { const c = new Set((q.correct as number[]) ?? []); e.target.checked ? c.add(i) : c.delete(i); set({ correct: [...c].sort() }); }} aria-label={`Jawaban benar: ${o || i + 1}`} className="h-5 w-5 accent-[#178a67]" />}
                  <select aria-label={`Ikon pilihan ${i + 1}`} title="Ikon pilihan" value={icons[i] ?? ""} onChange={(e) => cfg({ optionIcons: opts.map((_, j) => j === i ? e.target.value : icons[j] ?? "") })} className="w-14 shrink-0 rounded-xl border border-line bg-white px-2 py-2.5 text-center text-lg"><option value="">-</option>{["🌱","🌳","🌿","🍃","🌾","🌻","🌏","💧","🔥","🐾","🏡","👥","❤️","👍","👎","⭐","🎯","💡","📍","🛠️"].map(icon => <option key={icon} value={icon}>{icon}</option>)}</select>
                  <Input value={o} onChange={(e) => setOpt(i, e.target.value)} placeholder={`Pilihan ${i + 1}`} />
                  {(q.type === "mcq" || q.type === "image" || q.type === "multi") && (
                    <span className={`shrink-0 rounded-lg px-2 py-1 text-[11px] font-bold ${(q.type === "multi" ? (q.correct as number[] | null)?.includes(i) : q.correct === i) ? "bg-daun-soft text-daun" : "bg-paper text-muted"}`}>
                      {(q.type === "multi" ? (q.correct as number[] | null)?.includes(i) : q.correct === i) ? "✓ Jawaban benar" : "Tandai benar"}
                    </span>
                  )}
                  {q.type === "image" && <Input type="url" value={q.config.images?.[i] ?? ""} onChange={(e) => cfg({ images: opts.map((_, j) => (j === i ? e.target.value : q.config.images?.[j] ?? "")) })} placeholder="Alamat gambar https://" aria-label={`Gambar pilihan ${i + 1}`} />}
                  <Button variant="ghost" size="sm" disabled={opts.length <= 2} onClick={() => { cfg({ options: opts.filter((_, j) => j !== i), optionIcons: (q.config.optionIcons ?? []).filter((_, j) => j !== i), ...(q.type === "image" ? { images: (q.config.images ?? []).filter((_, j) => j !== i) } : {}) }); if (q.type === "mcq" || q.type === "image") set({ correct: null }); if (q.type === "multi") set({ correct: [] }); if (q.type === "ranking") set({ correct: null }); }} aria-label="Hapus pilihan">Hapus</Button>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Button variant="secondary" size="sm" disabled={opts.length >= 10} onClick={() => cfg({ options: [...opts, ""], ...(q.type === "image" ? { images: [...(q.config.images ?? []), ""] } : {}) })}>Tambah pilihan</Button>
              {(q.type === "mcq" || q.type === "image") && <span className="text-xs text-muted">Centang kotak untuk menandai jawaban benar. Untuk pilihan tunggal hanya satu opsi yang dapat dipilih; untuk pilihan jamak centang semua jawaban benar. Anda juga dapat memilih ikon visual di sebelah kiri setiap opsi.</span>}
              {q.type === "ranking" && <Toggle checked={rankKey} onChange={(v) => set({ correct: v ? opts.map((_, i) => i) : null, points: v ? 100 : 0 })} label="Nilai urutan" hint="Skor hanya jika urutan peserta persis sama." />}
            </div>
          </div>
        )}

        {q.type === "tf" && <Field label="Jawaban yang benar"><Select value={String(q.correct)} onChange={(e) => set({ correct: e.target.value === "true" })}><option value="true">Benar</option><option value="false">Salah</option></Select></Field>}

        {q.type === "short" && <Field label="Jawaban yang diterima" hint="Satu jawaban per baris. Huruf besar dan kecil dianggap sama."><Textarea rows={3} value={((q.correct as string[]) ?? []).join("\n")} onChange={(e) => set({ correct: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) })} /></Field>}

        {q.type === "geo" && (
          <div>
            <p className="mb-1 text-sm font-semibold">Tampilan awal peta</p>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Lintang"><Input type="number" step="any" min={-90} max={90} value={q.config.center?.[0] ?? ""} onChange={(e) => { const v = e.target.value; cfg({ center: v === "" ? undefined : [Number(v), q.config.center?.[1] ?? 118] }); }} placeholder="-2.5" /></Field>
              <Field label="Bujur"><Input type="number" step="any" min={-180} max={180} value={q.config.center?.[1] ?? ""} onChange={(e) => { const v = e.target.value; cfg({ center: v === "" ? undefined : [q.config.center?.[0] ?? -2.5, Number(v)] }); }} placeholder="118" /></Field>
              <Field label="Zoom (1 sampai 18)"><Input type="number" min={1} max={18} value={q.config.zoom ?? ""} onChange={(e) => cfg({ zoom: e.target.value === "" ? undefined : Math.round(Number(e.target.value)) })} placeholder="4" /></Field>
            </div>
            <p className="mt-1 text-xs text-muted">Kosongkan untuk menampilkan seluruh Indonesia. Peta memakai OpenStreetMap, jadi peserta perlu koneksi internet. Lokasi tersimpan sebagai lintang dan bujur, anonim disarankan.</p>
          </div>
        )}

        {q.type === "fib" && (
          <div>
            <p className="mb-1 text-sm font-semibold">Jawaban yang diterima per bagian kosong</p>
            {blankCount(q.prompt) === 0 && <p className="text-sm text-sirih">Belum ada bagian kosong. Tulis ___ pada kalimat.</p>}
            <ul className="space-y-2">
              {Array.from({ length: blankCount(q.prompt) }, (_, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-batik-soft text-sm font-extrabold text-batik">{i + 1}</span>
                  <Input value={(((q.correct as string[][] | null) ?? [])[i] ?? []).join("; ")} onChange={(e) => { const c = [...((q.correct as string[][] | null) ?? [])]; c[i] = e.target.value.split(";").map((x) => x.trim()); set({ correct: c }); }} onBlur={(e) => { const c = [...((q.correct as string[][] | null) ?? [])]; c[i] = e.target.value.split(";").map((x) => x.trim()).filter(Boolean); set({ correct: c }); }} placeholder="Pisahkan beberapa jawaban dengan titik koma" aria-label={`Jawaban bagian ${i + 1}`} />
                </li>
              ))}
            </ul>
            <p className="mt-1 text-xs text-muted">Huruf besar dan kecil dianggap sama. Skor diberikan jika semua bagian benar.</p>
          </div>
        )}

        {q.type === "match" && (
          <div>
            <p className="mb-1 text-sm font-semibold">Pasangan yang benar (kiri dipasangkan dengan kanan)</p>
            <ul className="space-y-2">
              {(q.config.pairs ?? []).map((p, i) => (
                <li key={i} className="flex items-center gap-2">
                  <Input value={p.left} onChange={(e) => cfg({ pairs: q.config.pairs!.map((x, j) => (j === i ? { ...x, left: e.target.value } : x)) })} placeholder={`Item kiri ${i + 1}`} />
                  <span aria-hidden className="text-muted">=</span>
                  <Input value={p.right} onChange={(e) => cfg({ pairs: q.config.pairs!.map((x, j) => (j === i ? { ...x, right: e.target.value } : x)) })} placeholder={`Pasangan ${i + 1}`} />
                  <Button variant="ghost" size="sm" disabled={(q.config.pairs?.length ?? 0) <= 2} onClick={() => { const pairs = q.config.pairs!.filter((_, j) => j !== i); set({ config: { ...q.config, pairs }, correct: pairs.map((_, k) => k) }); }} aria-label="Hapus pasangan">Hapus</Button>
                </li>
              ))}
            </ul>
            <Button className="mt-2" variant="secondary" size="sm" disabled={(q.config.pairs?.length ?? 0) >= 8} onClick={() => { const pairs = [...(q.config.pairs ?? []), { left: "", right: "" }]; set({ config: { ...q.config, pairs }, correct: pairs.map((_, k) => k) }); }}>Tambah pasangan</Button>
            <p className="mt-1 text-xs text-muted">Peserta melihat kolom kanan dalam urutan acak.</p>
          </div>
        )}

        {(q.type === "likert" || q.type === "rating") && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nilai terendah"><Input type="number" value={q.config.scaleMin ?? 1} onChange={(e) => cfg({ scaleMin: Number(e.target.value) })} /></Field>
            <Field label="Nilai tertinggi"><Select value={q.config.scaleMax ?? 5} onChange={(e) => cfg({ scaleMax: Number(e.target.value) })}>{[3, 4, 5, 6, 7, 10].map((n) => <option key={n}>{n}</option>)}</Select></Field>
            {q.type === "likert" && <div className="sm:col-span-2"><Field label="Label skala" hint="Satu label per baris, dari nilai terendah."><Textarea rows={5} value={(q.config.labels ?? []).join("\n")} onChange={(e) => cfg({ labels: e.target.value.split("\n") })} /></Field></div>}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          {scorable && <Field label="Poin"><Input type="number" min={0} value={q.points} onChange={(e) => set({ points: Number(e.target.value) })} /></Field>}
          <Field label="Batas waktu (detik)" hint="Kosongkan jika tanpa batas."><Input type="number" min={5} value={q.time_limit_s ?? ""} onChange={(e) => set({ time_limit_s: e.target.value ? Number(e.target.value) : null })} /></Field>
          {["open", "wordcloud", "short", "qna"].includes(q.type) && <Field label="Jawaban per peserta"><Input type="number" min={1} max={20} value={q.max_responses} onChange={(e) => set({ max_responses: Number(e.target.value) || 1 })} /></Field>}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Toggle checked={q.required} onChange={(v) => set({ required: v })} label="Wajib dijawab" />
          {["mcq", "image", "multi"].includes(q.type) && <Toggle checked={q.shuffle} onChange={(v) => set({ shuffle: v })} label="Acak urutan pilihan" hint="Urutan berbeda untuk tiap peserta." />}
          <Toggle checked={q.anonymous} onChange={(v) => set({ anonymous: v })} label="Jawaban anonim" hint="Jawaban tidak ditautkan ke peserta, tanpa poin, dan tidak bisa dipasangkan antara pre-test dan post-test." />
        </div>

        {scorable && <Field label="Penjelasan jawaban" hint="Ditampilkan kepada peserta setelah pertanyaan ditutup."><Textarea rows={2} value={q.explanation ?? ""} onChange={(e) => set({ explanation: e.target.value || null })} /></Field>}
        <Field label={q.type === "pin" ? "Alamat gambar (wajib)" : "Alamat gambar (opsional)"} hint={q.type === "pin" ? "Gambar tempat peserta menandai satu titik, misalnya peta atau denah. Harus tautan gambar yang sudah ada di internet." : "Tautan gambar yang sudah ada di internet."}><Input type="url" value={q.media_url ?? ""} onChange={(e) => set({ media_url: e.target.value || null })} placeholder="https://" /></Field>
      </div>
    </div>
  );
}
