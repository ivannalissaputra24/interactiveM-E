import { lazy, Suspense } from "react";
import { t, useLang } from "../lib/i18n";
import type React from "react";
import { useMemo, useState } from "react";
import type { Answer, Question } from "../../shared/questions";
import { BLANK, optionsOf, scaleOf } from "../../shared/questions";
import { Button } from "../components/ui";
import { LIKERT_DEFAULT } from "../lib/id";

const BADGE = ["bg-batik text-white", "bg-kunyit text-ink", "bg-daun text-white", "bg-sirih text-white", "bg-[#6d4bc2] text-white", "bg-[#0d8ab5] text-white"];

function seededOrder(n: number, seed: string): number[] {
  let h = 2166136261; for (const ch of seed) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296;
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function AnswerInput({ q, seed, busy, onSubmit }: { q: Question; seed: string; busy: boolean; onSubmit: (a: Answer) => void }) {
  const lang = useLang();
  const opts = q.type === "tf" ? optionsOf(q).map((o) => (lang === "en" ? (o === "Benar" ? "True" : "False") : o)) : q.type === "ynm" ? optionsOf(q).map((o) => t(o)) : optionsOf(q);
  const order = useMemo(() => (q.shuffle && ["mcq", "image", "multi"].includes(q.type) ? seededOrder(opts.length, seed + q.id) : opts.map((_, i) => i)), [q.id, q.shuffle, opts.length, seed]);
  const [one, setOne] = useState<number | boolean | null>(null);
  const [many, setMany] = useState<number[]>([]);
  const [rank, setRank] = useState<number[]>(() => seededOrder(opts.length, seed + q.id));
  const [text, setText] = useState("");
  const submit = (a: Answer) => onSubmit(a);

  const Submit = ({ ok, a }: { ok: boolean; a: Answer }) => <Button size="lg" className="mt-4 w-full" disabled={!ok || busy} onClick={() => submit(a)}>{busy ? "Mengirim…" : t("Kirim jawaban")}</Button>;

  if (q.type === "geo") return <GeoInput q={q} Submit={Submit} />;
  if (q.type === "pin") return <PinInput q={q} Submit={Submit} />;
  if (q.type === "image") {
    return (
      <div>
        <div role="radiogroup" aria-label={t("Pilihan gambar")} className="grid grid-cols-2 gap-2.5">
          {order.map((i, pos) => (
            <button key={i} role="radio" aria-checked={one === i} onClick={() => setOne(i)} className={`overflow-hidden rounded-2xl border-2 text-left font-semibold ${one === i ? "border-batik bg-batik-soft" : "border-line bg-white"}`}>
              <img src={q.config.images?.[i]} alt={opts[i]} className="h-28 w-full object-cover" />
              <span className="flex items-center gap-2 p-2.5 text-sm"><span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-extrabold ${BADGE[pos % BADGE.length]}`}>{String.fromCharCode(65 + pos)}</span><span className="mr-1 text-2xl" aria-hidden="true">{q.config.optionIcons?.[i] ?? ""}</span>{opts[i]}</span>
            </button>
          ))}
        </div>
        <Submit ok={one !== null} a={one as Answer} />
      </div>
    );
  }
  if (q.type === "mcq" || q.type === "ynm" || q.type === "tf") {
    const idxOf = (i: number) => (q.type === "tf" ? i === 0 : i);
    const sel = (i: number) => (q.type === "tf" ? one === (i === 0) : one === i);
    return (
      <div>
        <div role="radiogroup" aria-label={t("Pilihan jawaban")} className="grid gap-2.5">
          {order.map((i, pos) => (
            <button key={i} role="radio" aria-checked={sel(i)} onClick={() => setOne(idxOf(i) as number | boolean)} className={`flex items-center gap-3 rounded-2xl border-2 p-3.5 text-left font-semibold transition-colors ${sel(i) ? "border-batik bg-batik-soft" : "border-line bg-white"}`}>
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-sm font-extrabold ${BADGE[pos % BADGE.length]}`}>{String.fromCharCode(65 + pos)}</span><span className="text-2xl" aria-hidden="true">{q.config.optionIcons?.[i] ?? ""}</span><span className="flex-1">{opts[i]}</span>
            </button>
          ))}
        </div>
        <Submit ok={one !== null} a={one as Answer} />
      </div>
    );
  }
  if (q.type === "multi") {
    return (
      <div>
        <p className="mb-2 text-sm text-muted">{t("Pilih semua yang sesuai.")}</p>
        <div className="grid gap-2.5">
          {order.map((i, pos) => { const on = many.includes(i); return (
            <button key={i} role="checkbox" aria-checked={on} onClick={() => setMany(on ? many.filter((x) => x !== i) : [...many, i])} className={`flex items-center gap-3 rounded-2xl border-2 p-3.5 text-left font-semibold ${on ? "border-batik bg-batik-soft" : "border-line bg-white"}`}>
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-sm font-extrabold ${on ? "bg-batik text-white" : "bg-paper text-muted"}`}>{on ? "✓" : String.fromCharCode(65 + pos)}</span><span className="text-2xl" aria-hidden="true">{q.config.optionIcons?.[i] ?? ""}</span><span className="flex-1">{opts[i]}</span>
            </button>); })}
        </div>
        <Submit ok={many.length > 0} a={many} />
      </div>
    );
  }
  if (q.type === "ranking") {
    const move = (p: number, d: number) => { const r = [...rank]; [r[p], r[p + d]] = [r[p + d], r[p]]; setRank(r); };
    return (
      <div>
        <p className="mb-2 text-sm text-muted">{t("Urutkan dari yang paling penting (teratas). Gunakan tombol panah.")}</p>
        <ol className="grid gap-2">
          {rank.map((i, p) => (
            <li key={i} className="flex items-center gap-2 rounded-2xl border-2 border-line bg-white p-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-batik-soft text-sm font-extrabold text-batik">{p + 1}</span>
              <span className="flex-1 font-semibold">{opts[i]}</span>
              <Button variant="secondary" size="sm" disabled={p === 0} onClick={() => move(p, -1)} aria-label={`Naikkan ${opts[i]}`}>{t("Naik")}</Button>
              <Button variant="secondary" size="sm" disabled={p === rank.length - 1} onClick={() => move(p, 1)} aria-label={`Turunkan ${opts[i]}`}>{t("Turun")}</Button>
            </li>
          ))}
        </ol>
        <Submit ok a={rank} />
      </div>
    );
  }
  if (q.type === "likert" || q.type === "rating") {
    const { min, max } = scaleOf(q);
    const vals = Array.from({ length: max - min + 1 }, (_, i) => min + i);
    if (q.type === "likert") {
      const labels = q.config.labels?.length ? q.config.labels : vals.length === 5 ? LIKERT_DEFAULT : vals.map(String);
      return (
        <div>
          <div role="radiogroup" className="grid gap-2">{vals.map((v, i) => (
            <button key={v} role="radio" aria-checked={one === v} onClick={() => setOne(v)} className={`rounded-2xl border-2 p-3.5 text-left font-semibold ${one === v ? "border-batik bg-batik-soft" : "border-line bg-white"}`}>{labels[i] ?? v}</button>))}</div>
          <Submit ok={one !== null} a={one as number} />
        </div>
      );
    }
    return (
      <div>
        <div role="radiogroup" className="flex flex-wrap justify-center gap-2">{vals.map((v) => (
          <button key={v} role="radio" aria-checked={one === v} onClick={() => setOne(v)} className={`h-14 w-14 rounded-2xl border-2 text-lg font-extrabold ${one === v ? "border-batik bg-batik text-white" : "border-line bg-white"}`}>{v}</button>))}</div>
        <div className="mt-2 flex justify-between text-xs text-muted"><span>{t("Terendah")}</span><span>{t("Tertinggi")}</span></div>
        <Submit ok={one !== null} a={one as number} />
      </div>
    );
  }
  if (q.type === "fib") return <FibInput q={q} Submit={Submit} />;
  if (q.type === "match") return <MatchInput q={q} seed={seed} Submit={Submit} />;
  const long = q.type === "open" || q.type === "qna";
  const maxLen = q.config.maxLength ?? (long ? 1000 : 120);
  return (
    <div>
      {long
        ? <textarea rows={5} maxLength={maxLen} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-2xl border-2 border-line p-3.5 focus:border-batik" placeholder={q.type === "qna" ? t("Tulis pertanyaan Anda") : t("Tulis jawaban Anda")} aria-label={t("Jawaban")} />
        : <input maxLength={maxLen} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-2xl border-2 border-line p-3.5 text-lg focus:border-batik" placeholder={q.type === "wordcloud" ? t("Satu kata atau frasa singkat") : t("Ketik jawaban")} aria-label={t("Jawaban")} />}
      <Submit ok={text.trim().length > 0} a={text} />
    </div>
  );
}

type SubmitC = (p: { ok: boolean; a: Answer }) => React.ReactElement;

function FibInput({ q, Submit }: { q: Question; Submit: SubmitC }) {
  useLang();
  const parts = q.prompt.split(BLANK);
  const [vals, setVals] = useState<string[]>(() => Array(parts.length - 1).fill(""));
  return (
    <div>
      <p className="mb-3 text-sm text-muted">{t("Isi bagian yang kosong.")}</p>
      <div className="grid gap-3">
        {vals.map((v, i) => (
          <label key={i} className="block">
            <span className="mb-1 block text-sm font-semibold">Isian {i + 1}</span>
            <input maxLength={120} value={v} onChange={(e) => setVals(vals.map((x, j) => (j === i ? e.target.value : x)))} className="w-full rounded-2xl border-2 border-line p-3.5 text-lg focus:border-batik" />
          </label>
        ))}
      </div>
      <Submit ok={vals.every((v) => v.trim().length > 0)} a={vals.map((v) => v.trim())} />
    </div>
  );
}

function MatchInput({ q, seed, Submit }: { q: Question; seed: string; Submit: SubmitC }) {
  useLang();
  const pairs = q.config.pairs ?? [];
  const rightOrder = useMemo(() => seededOrder(pairs.length, seed + q.id + "m"), [q.id, pairs.length, seed]);
  const [pick, setPick] = useState<(number | null)[]>(() => pairs.map(() => null));
  const used = new Set(pick.filter((x): x is number => x !== null));
  return (
    <div>
      <p className="mb-3 text-sm text-muted">{t("Pilih pasangan untuk setiap item. Tiap pasangan hanya dipakai sekali.")}</p>
      <ul className="grid gap-3">
        {pairs.map((p, i) => (
          <li key={i} className="rounded-2xl border-2 border-line bg-white p-3">
            <p className="mb-2 font-semibold">{p.left}</p>
            <select value={pick[i] ?? ""} onChange={(e) => setPick(pick.map((x, j) => (j === i ? (e.target.value === "" ? null : Number(e.target.value)) : x)))} className="w-full rounded-xl border-2 border-line bg-white p-2.5" aria-label={`Pasangan untuk ${p.left}`}>
              <option value="">{t("Pilih pasangan")}</option>
              {rightOrder.map((r) => <option key={r} value={r} disabled={used.has(r) && pick[i] !== r}>{pairs[r].right}</option>)}
            </select>
          </li>
        ))}
      </ul>
      <Submit ok={pick.every((x) => x !== null)} a={pick as number[]} />
    </div>
  );
}

function PinInput({ q, Submit }: { q: Question; Submit: SubmitC }) {
  useLang();
  const [pt, setPt] = useState<{ x: number; y: number } | null>(null);
  const place = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPt({ x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) });
  };
  return (
    <div>
      <p className="mb-2 text-sm text-muted">{t("Ketuk gambar untuk menandai satu titik. Ketuk lagi untuk memindahkannya.")}</p>
      <div className="relative cursor-crosshair overflow-hidden rounded-2xl border-2 border-line" onClick={place} role="img" aria-label={t("Gambar untuk ditandai")}>
        <img src={q.media_url ?? ""} alt="" draggable={false} className="block w-full select-none" />
        {pt && <span className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-sirih shadow" style={{ left: `${pt.x * 100}%`, top: `${pt.y * 100}%` }} />}
      </div>
      <Submit ok={pt !== null} a={pt as Answer} />
    </div>
  );
}

const GeoPickerLazy = lazy(() => import("./MapView").then((m) => ({ default: m.GeoPicker })));

function GeoInput({ q, Submit }: { q: Question; Submit: SubmitC }) {
  useLang();
  const [pt, setPt] = useState<{ lat: number; lng: number } | null>(null);
  return (
    <div>
      <p className="mb-2 text-sm text-muted">{t("Ketuk peta untuk menandai lokasi. Ketuk lagi untuk memindahkannya.")}</p>
      <Suspense fallback={<div className="grid h-72 place-items-center rounded-2xl bg-paper text-muted">{t("Memuat peta…")}</div>}>
        <GeoPickerLazy center={q.config.center} zoom={q.config.zoom} onPick={setPt} />
      </Suspense>
      {pt && <p className="mt-1 text-xs text-muted" role="status">{pt.lat.toFixed(4)}, {pt.lng.toFixed(4)}</p>}
      <Submit ok={pt !== null} a={pt as Answer} />
    </div>
  );
}
