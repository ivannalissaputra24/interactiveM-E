// Single source of truth for question types: validation, scoring and summaries.
// Used by the Worker, the session Durable Object and the web app.

export const QUESTION_TYPES = [
  "mcq", "multi", "tf", "short", "ranking", "likert", "rating", "ynm", "open", "wordcloud", "fib", "match", "image", "pin", "qna", "geo",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export interface QuestionConfig {
  options?: string[];       // mcq, multi, ranking
  scaleMin?: number;        // likert, rating
  scaleMax?: number;
  labels?: string[];        // likert anchors, one per point
  maxLength?: number;       // open, short, wordcloud
  pairs?: { left: string; right: string }[]; // match
  images?: string[];        // image: one URL per option
  optionIcons?: string[];   // optional emoji/icon per answer choice
  center?: [number, number]; // geo: initial map centre [lat, lng]
  zoom?: number;            // geo: initial zoom (1..18)
}

export interface Question {
  id: string;
  round_id: string;
  position: number;
  type: QuestionType;
  prompt: string;
  config: QuestionConfig;
  correct: unknown;         // mcq: number, multi: number[], tf: boolean, short: string[], ranking: number[]
  points: number;
  time_limit_s: number | null;
  required: boolean;
  shuffle: boolean;
  anonymous: boolean;
  max_responses: number;
  explanation: string | null;
  media_url: string | null;
  source_question_id: string | null;
}

export type PinAnswer = { x: number; y: number };
export type GeoAnswer = { lat: number; lng: number };
export type Answer = number | number[] | boolean | string | string[] | PinAnswer | GeoAnswer;

export const YNM_OPTIONS = ["Ya", "Tidak", "Mungkin"];

/** Question types that can be scored as right or wrong. */
export const SCORABLE: QuestionType[] = ["mcq", "multi", "tf", "short", "ranking", "fib", "match", "image"];
export const BLANK = "___";
export const blankCount = (prompt: string) => prompt.split(BLANK).length - 1;
export const isScorable = (q: Pick<Question, "type" | "correct">) =>
  SCORABLE.includes(q.type) && q.correct !== null && q.correct !== undefined &&
  !(Array.isArray(q.correct) && q.correct.length === 0);

export const optionsOf = (q: Pick<Question, "type" | "config">): string[] =>
  q.type === "ynm" ? YNM_OPTIONS : q.type === "tf" ? ["Benar", "Salah"] : q.config.options ?? [];

export const scaleOf = (q: Pick<Question, "config" | "type">) => ({
  min: q.config.scaleMin ?? 1,
  max: q.config.scaleMax ?? (q.type === "likert" ? 5 : 5),
});

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Returns an error message in Indonesian, or null when the answer is valid. */
export function validateAnswer(q: Question, a: unknown): string | null {
  const opts = optionsOf(q);
  switch (q.type) {
    case "mcq":
    case "image":
    case "ynm":
      return Number.isInteger(a) && (a as number) >= 0 && (a as number) < opts.length ? null : "Pilihan tidak valid.";
    case "tf":
      return typeof a === "boolean" ? null : "Jawaban tidak valid.";
    case "multi":
      return Array.isArray(a) && a.length > 0 && new Set(a).size === a.length &&
        a.every((i) => Number.isInteger(i) && i >= 0 && i < opts.length)
        ? null : "Pilihan tidak valid.";
    case "ranking":
      return Array.isArray(a) && a.length === opts.length &&
        [...a].sort((x, y) => x - y).every((v, i) => v === i)
        ? null : "Urutan tidak valid.";
    case "likert":
    case "rating": {
      const { min, max } = scaleOf(q);
      return Number.isInteger(a) && (a as number) >= min && (a as number) <= max ? null : "Nilai di luar skala.";
    }
    case "fib": {
      const n = blankCount(q.prompt);
      return Array.isArray(a) && a.length === n && a.every((x) => typeof x === "string" && x.trim() && x.length <= 120) ? null : "Isi semua bagian yang kosong.";
    }
    case "match": {
      const n = q.config.pairs?.length ?? 0;
      return Array.isArray(a) && a.length === n && a.every((x) => Number.isInteger(x) && (x as number) >= 0 && (x as number) < n) ? null : "Pasangkan semua item.";
    }
    case "pin": {
      const p = a as PinAnswer | null;
      return p && typeof p === "object" && !Array.isArray(p) && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 ? null : "Titik tidak valid.";
    }
    case "geo": {
      const g = a as GeoAnswer | null;
      return g && typeof g === "object" && !Array.isArray(g) && Number.isFinite(g.lat) && Number.isFinite(g.lng) && Math.abs(g.lat) <= 90 && Math.abs(g.lng) <= 180 ? null : "Lokasi tidak valid.";
    }
    case "short":
    case "open":
    case "qna":
    case "wordcloud": {
      if (typeof a !== "string" || !a.trim()) return "Jawaban tidak boleh kosong.";
      return a.length > (q.config.maxLength ?? (q.type === "open" || q.type === "qna" ? 1000 : 120)) ? "Jawaban terlalu panjang." : null;
    }
  }
}

export function isCorrect(q: Question, a: Answer): boolean | null {
  if (!isScorable(q)) return null;
  switch (q.type) {
    case "mcq":
    case "image": return a === q.correct;
    case "tf": return a === q.correct;
    case "multi": {
      const c = [...(q.correct as number[])].sort(); const x = [...(a as number[])].sort();
      return c.length === x.length && c.every((v, i) => v === x[i]);
    }
    case "ranking": {
      const c = q.correct as number[]; const x = a as number[];
      return c.length === x.length && c.every((v, i) => v === x[i]);
    }
    case "short": return (q.correct as string[]).some((c) => norm(c) === norm(a as string));
    case "fib": return (q.correct as string[][]).every((accepted, i) => accepted.some((c) => norm(c) === norm((a as string[])[i] ?? "")));
    case "match": return (a as number[]).every((v, i) => v === i); // the right-hand item at index i belongs to left item i
    default: return null;
  }
}

export interface ScoreInput { correct: boolean | null; elapsedMs: number; streak: number; timeBonus: boolean; streakBonus: boolean }

/** Points for one response. Time bonus: up to +50% for answering instantly. Streak: +10% per prior correct, capped at +50%. */
export function computePoints(q: Question, s: ScoreInput): number {
  if (!s.correct || q.points <= 0) return 0;
  let p = q.points;
  if (s.timeBonus && q.time_limit_s) {
    const frac = Math.max(0, 1 - s.elapsedMs / (q.time_limit_s * 1000));
    p += q.points * 0.5 * frac;
  }
  if (s.streakBonus) p += q.points * Math.min(0.5, 0.1 * s.streak);
  return Math.round(p);
}

// ---- Summaries --------------------------------------------------------------

export interface ResponseLite { participant_id: string | null; answer: Answer; is_correct: boolean | null; seq?: number }

export interface Summary {
  total: number;
  /** option counts for choice-like types; scale counts for likert/rating */
  counts: number[];
  labels: string[];
  mean: number | null;
  correctRate: number | null;
  words: { text: string; count: number }[];
  texts: string[];
  /** ranking: mean position (1 = top) per option */
  meanRank: number[];
  /** pin: normalised click positions (0..1) on the question image */
  pins: { x: number; y: number }[];
  /** geo: submitted map locations */
  geo: { lat: number; lng: number }[];
}

const STOPWORDS = new Set("dan yang di ke dari untuk dengan pada ini itu atau juga saya kami kita adalah ada tidak akan sudah lebih the a of to".split(" "));

export function summarize(q: Question, rs: ResponseLite[]): Summary {
  const out: Summary = { total: rs.length, counts: [], labels: [], mean: null, correctRate: null, words: [], texts: [], meanRank: [], pins: [], geo: [] };
  const opts = optionsOf(q);
  const scored = rs.filter((r) => r.is_correct !== null);
  if (scored.length) out.correctRate = scored.filter((r) => r.is_correct).length / scored.length;

  if (q.type === "mcq" || q.type === "image" || q.type === "ynm" || q.type === "tf" || q.type === "multi") {
    out.labels = opts;
    out.counts = opts.map(() => 0);
    for (const r of rs) {
      const picks = Array.isArray(r.answer) ? (r.answer as number[]) : [q.type === "tf" ? (r.answer ? 0 : 1) : (r.answer as number)];
      for (const p of picks) if (out.counts[p] !== undefined) out.counts[p]++;
    }
  } else if (q.type === "likert" || q.type === "rating") {
    const { min, max } = scaleOf(q);
    out.labels = Array.from({ length: max - min + 1 }, (_, i) => q.type === "likert" && q.config.labels?.[i] ? q.config.labels[i] : String(min + i));
    out.counts = out.labels.map(() => 0);
    let sum = 0;
    for (const r of rs) { const v = r.answer as number; out.counts[v - min]++; sum += v; }
    out.mean = rs.length ? sum / rs.length : null;
  } else if (q.type === "ranking") {
    out.labels = opts;
    const sums = opts.map(() => 0);
    for (const r of rs) (r.answer as number[]).forEach((optIdx, pos) => (sums[optIdx] += pos + 1));
    out.meanRank = sums.map((s) => (rs.length ? s / rs.length : 0));
  } else if (q.type === "fib") {
    // Correct rate per blank.
    const blanks = blankCount(q.prompt);
    out.labels = Array.from({ length: blanks }, (_, i) => `Isian ${i + 1}`);
    out.counts = out.labels.map((_, i) => rs.filter((r) => (q.correct as string[][])[i]?.some((c) => norm(c) === norm((r.answer as string[])[i] ?? ""))).length);
    out.texts = rs.map((r) => (r.answer as string[]).join(" | "));
  } else if (q.type === "match") {
    // Number of participants who matched each left item correctly.
    const pairs = q.config.pairs ?? [];
    out.labels = pairs.map((p) => p.left);
    out.counts = pairs.map((_, i) => rs.filter((r) => (r.answer as number[])[i] === i).length);
  } else if (q.type === "geo") {
    out.geo = rs.map((r) => r.answer as GeoAnswer).filter((g) => g && typeof g.lat === "number");
  } else if (q.type === "pin") {
    out.pins = rs.map((r) => r.answer as PinAnswer).filter((p) => p && typeof p.x === "number");
  } else if (q.type === "wordcloud") {
    const m = new Map<string, number>();
    for (const r of rs) { const w = norm(String(r.answer)); if (w) m.set(w, (m.get(w) ?? 0) + 1); }
    out.words = [...m].map(([text, count]) => ({ text, count })).sort((a, b) => b.count - a.count);
  } else {
    out.texts = rs.map((r) => String(r.answer));
    if (q.type === "open" || q.type === "qna") {
      const m = new Map<string, number>();
      for (const t of out.texts) for (const w of norm(t).split(/[^\p{L}\p{N}]+/u)) if (w.length > 3 && !STOPWORDS.has(w)) m.set(w, (m.get(w) ?? 0) + 1);
      out.words = [...m].map(([text, count]) => ({ text, count })).sort((a, b) => b.count - a.count).slice(0, 40);
    }
  }
  return out;
}

/** Strip answer keys before sending a question to a participant. */
export const publicQuestion = (q: Question): Question => ({ ...q, correct: null, explanation: null });
