import { lazy, Suspense } from "react";
import { motion } from "motion/react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, XAxis, YAxis } from "recharts";
import type { Question, Summary } from "../../shared/questions";
import { num, pct } from "../lib/id";

const PALETTE = ["#27379b", "#f4b73f", "#178a67", "#d9482b", "#6d4bc2", "#0d8ab5", "#a3541f", "#5b6285"];

export function WordCloud({ words, big }: { words: { text: string; count: number }[]; big?: boolean }) {
  if (!words.length) return <p className="py-8 text-center text-sm text-muted">Belum ada kata.</p>;
  const max = words[0].count, base = big ? 22 : 14, span = big ? 54 : 26;
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 py-4" aria-label="Awan kata">
      {words.slice(0, 40).map((w, i) => (
        <motion.span key={w.text} initial={{ opacity: 0, scale: .72, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ delay: Math.min(i * .025, .5), type: "spring", stiffness: 180, damping: 15 }} className="font-extrabold leading-none transition-all" style={{ fontSize: base + (span * w.count) / max, color: PALETTE[i % PALETTE.length] }} title={`${w.count} kali`}>{w.text}</motion.span>
      ))}
    </div>
  );
}

/** Results for one question. `showKey` marks the correct option (facilitator view only). */
const GeoResultsLazy = lazy(() => import("./MapView").then((m) => ({ default: m.GeoResults })));

export function ResultView({ q, s, showKey, big }: { q: Question; s: Summary; showKey?: boolean; big?: boolean }) {
  const h = big ? 44 : 34;
  const keyNote = (q.type === "fib" || q.type === "match") ? <p className="mb-1 text-xs text-muted">Jumlah peserta yang benar pada tiap {q.type === "fib" ? "isian" : "item"}{s.correctRate !== null ? `. Semua benar: ${pct(s.correctRate)}` : ""}</p> : null;
  if (q.type === "wordcloud" || (q.type === "open" && false)) return <WordCloud words={s.words} big={big} />;
  if (q.type === "geo") {
    return (
      <div>
        <Suspense fallback={<p className="text-muted">Memuat peta…</p>}><GeoResultsLazy points={s.geo} center={q.config.center} zoom={q.config.zoom} height={big ? 460 : 280} /></Suspense>
        <p className="mt-1 text-center text-sm text-muted">{s.geo.length} lokasi.</p>
      </div>
    );
  }
  if (q.type === "pin") {
    return (
      <div>
        <div className="relative mx-auto overflow-hidden rounded-2xl border border-line" style={{ maxWidth: big ? 720 : 480 }}>
          <img src={q.media_url ?? ""} alt="" className="block w-full" />
          {s.pins.map((p, i) => <span key={i} className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white bg-sirih/70" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }} />)}
        </div>
        <p className="mt-1 text-center text-sm text-muted">{s.pins.length} titik. Titik yang bertumpuk menandakan area yang banyak dipilih.</p>
      </div>
    );
  }
  if (q.type === "open" || q.type === "short" || q.type === "qna") {
    return (
      <div className="space-y-3">
        {(q.type === "open" || q.type === "qna") && s.words.length > 0 && <WordCloud words={s.words.slice(0, 15)} big={false} />}
        <ul className={`space-y-2 overflow-auto ${big ? "max-h-[48dvh] text-lg" : "max-h-72 text-sm"}`}>
          {s.texts.slice().reverse().map((t, i) => <li key={i} className="rounded-xl bg-paper px-3.5 py-2.5">{t}</li>)}
          {s.texts.length === 0 && <li className="text-center text-muted">Belum ada jawaban.</li>}
        </ul>
        {q.type === "short" && s.correctRate !== null && <p className="text-sm text-muted">Benar: {pct(s.correctRate)}</p>}
      </div>
    );
  }
  if (q.type === "ranking") {
    const data = s.labels.map((l, i) => ({ label: l, rank: s.meanRank[i] })).sort((a, b) => a.rank - b.rank);
    return (
      <div style={{ height: data.length * h + 40 }}>
        <p className="mb-1 text-xs text-muted">Rata-rata posisi, makin kecil makin diprioritaskan</p>
        <ResponsiveContainer><BarChart data={data} layout="vertical" margin={{ right: 40 }}><CartesianGrid horizontal={false} stroke="#dde0ee" /><XAxis type="number" hide domain={[0, data.length]} /><YAxis type="category" dataKey="label" width={big ? 220 : 130} tick={{ fontSize: big ? 16 : 12 }} /><Bar dataKey="rank" fill="#27379b" radius={6} isAnimationActive={true} animationDuration={850}><LabelList dataKey="rank" position="right" formatter={(v: any) => Number(v).toFixed(1)} /></Bar></BarChart></ResponsiveContainer>
      </div>
    );
  }
  const perItem = q.type === "fib" || q.type === "match";
  const total = perItem ? Math.max(1, s.total) : Math.max(1, s.counts.reduce((a, b) => a + b, 0));
  const scale = q.type === "likert" || q.type === "rating";
  const correct = new Set<number>(showKey ? (q.type === "tf" ? [q.correct === true ? 0 : 1] : (q.type === "mcq" || q.type === "image") ? [q.correct as number] : Array.isArray(q.correct) && q.type === "multi" ? (q.correct as number[]) : []) : []);
  const data = s.labels.map((l, i) => ({ label: l, n: s.counts[i], share: s.counts[i] / total, ok: correct.has(i) }));
  if (scale) {
    return (
      <div>
        <p className="mb-1 text-sm text-muted">Rata-rata <strong className="text-ink">{num(s.mean, 2)}</strong> dari {s.total} jawaban</p>
        <div className="h-60"><ResponsiveContainer><BarChart data={data}><CartesianGrid vertical={false} stroke="#dde0ee" /><XAxis dataKey="label" tick={{ fontSize: big ? 14 : 11 }} interval={0} /><YAxis allowDecimals={false} width={28} tick={{ fontSize: 12 }} /><Bar dataKey="n" fill="#27379b" radius={[6, 6, 0, 0]} isAnimationActive={true} animationDuration={850}><LabelList dataKey="n" position="top" /></Bar></BarChart></ResponsiveContainer></div>
      </div>
    );
  }
  return (
    <div>
    {keyNote}
    <div style={{ height: data.length * h + 24 }}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ right: 120 }}>
          <XAxis type="number" hide domain={[0, "dataMax"]} /><YAxis type="category" dataKey="label" width={big ? 240 : 140} tick={{ fontSize: big ? 18 : 12 }} />
          <Bar dataKey="n" radius={6} isAnimationActive={true} animationDuration={850}>
            {data.map((d, i) => <Cell key={i} fill={showKey ? (d.ok ? "#178a67" : "#b9bfd8") : PALETTE[i % PALETTE.length]} />)}
            <LabelList dataKey="n" position="right" fill="#151a33" fontSize={big ? 18 : 12} fontWeight={700} formatter={(v: any) => `${v} (${Math.round((Number(v) / total) * 100)}%)`} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
    </div>
  );
}
