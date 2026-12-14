// Pure analysis functions over an activity dataset. Run in the browser (the Worker's free CPU budget is tiny)
// and in tests, so every number on screen and in exports comes from one implementation.
import { isScorable, optionsOf, scaleOf, summarize, type Answer, type Question, type Summary } from "./questions";

export interface Dataset {
  activity: { id: string; title: string; identity_mode: string };
  rounds: { id: string; kind: string; title: string; position: number }[];
  questions: Question[];
  sessions: { id: string; round_id: string; join_code: string; status: string; started_at: string | null; ended_at: string | null }[];
  participants: { id: string; nickname: string | null; full_name: string | null; created_at: string }[];
  sessionParticipants: { session_id: string; participant_id: string; team_id: string | null; joined_at: string }[];
  teams: { id: string; session_id: string; name: string }[];
  demographics: { id: string; key: string; label: string; kind: string; options: string[] }[];
  attributes: { participant_id: string; field_id: string; value: string }[];
  indicators: Indicator[];
  votes: { response_id: string; n: number }[];
  codebook: { id: string; label: string; keywords: string }[];
  codes: { response_id: string; code_id: string }[];
}
export interface Resp {
  id: string; session_id: string; question_id: string; participant_id: string | null; seq: number;
  answer: Answer; is_correct: boolean | null; points: number; elapsed_ms: number | null; submitted_at: string;
}
export interface Filter { sessionId?: string; roundId?: string; fieldId?: string; value?: string }

export function applyFilter(ds: Dataset, rs: Resp[], f: Filter) {
  const sessions = new Set(ds.sessions.filter((s) => (!f.sessionId || s.id === f.sessionId) && (!f.roundId || s.round_id === f.roundId)).map((s) => s.id));
  const attr = new Map<string, string>();
  if (f.fieldId) for (const a of ds.attributes) if (a.field_id === f.fieldId) attr.set(a.participant_id, a.value);
  const keep = (pid: string) => !f.fieldId || !f.value || attr.get(pid) === f.value;
  const P = new Set(ds.sessionParticipants.filter((x) => sessions.has(x.session_id) && keep(x.participant_id)).map((x) => x.participant_id));
  const R = rs.filter((r) => sessions.has(r.session_id) && (r.participant_id ? P.has(r.participant_id) : !f.fieldId));
  return { sessions, participants: P, responses: R };
}

const toLite = (rs: Resp[]) => rs.map((r) => ({ participant_id: r.participant_id, answer: r.answer, is_correct: r.is_correct }));

export interface QuestionStat {
  q: Question; summary: Summary; responders: number; engagement: number | null; roundTitle: string;
}

export function questionStats(ds: Dataset, rs: Resp[], participants: Set<string>): QuestionStat[] {
  const roundTitle = new Map(ds.rounds.map((r) => [r.id, r.title]));
  return ds.questions.map((q) => {
    const mine = rs.filter((r) => r.question_id === q.id);
    const first = mine.filter((r) => r.seq === 1);
    // For correctness and scale summaries only the first answer per person counts; word clouds and open text keep all.
    const basis = q.type === "wordcloud" || q.type === "open" || q.type === "qna" || q.type === "short" ? mine : first;
    const responders = q.anonymous ? first.length : new Set(first.map((r) => r.participant_id)).size;
    return { q, summary: summarize(q, toLite(basis)), responders, engagement: participants.size ? Math.min(1, responders / participants.size) : null, roundTitle: roundTitle.get(q.round_id) ?? "" };
  });
}

export interface PersonScore { participant_id: string; answered: number; correct: number; pct: number | null; points: number }

/** Knowledge score per participant over scorable questions, counting each question once (first answer). */
export function participantScores(ds: Dataset, rs: Resp[], roundId?: string): PersonScore[] {
  const scorable = new Set(ds.questions.filter((q) => isScorable(q) && (!roundId || q.round_id === roundId)).map((q) => q.id));
  const by = new Map<string, Map<string, Resp>>();
  const pts = new Map<string, number>();
  for (const r of rs) {
    if (!r.participant_id || !scorable.has(r.question_id)) continue;
    pts.set(r.participant_id, (pts.get(r.participant_id) ?? 0) + r.points);
    if (r.seq !== 1) continue;
    if (!by.has(r.participant_id)) by.set(r.participant_id, new Map());
    by.get(r.participant_id)!.set(r.question_id, r);
  }
  return [...by].map(([pid, m]) => {
    const answered = m.size, correct = [...m.values()].filter((r) => r.is_correct).length;
    return { participant_id: pid, answered, correct, pct: answered ? correct / answered : null, points: pts.get(pid) ?? 0 };
  });
}

export interface PrePost {
  pairs: { participant_id: string; pre: number; post: number; gain: number }[];
  meanPre: number | null; meanPost: number | null; gainPoints: number | null; improvementPct: number | null;
  questions: { pre: Question; post: Question; preRate: number | null; postRate: number | null; delta: number | null }[];
}

/** Compare linked items (post.source_question_id = pre.id) and participants present in both rounds. */
export function prePost(ds: Dataset, rs: Resp[], preRound: string, postRound: string): PrePost {
  const preQs = ds.questions.filter((q) => q.round_id === preRound && isScorable(q));
  const postQs = ds.questions.filter((q) => q.round_id === postRound && isScorable(q));
  const linked = postQs.map((post) => ({ post, pre: preQs.find((p) => p.id === post.source_question_id || (p.source_question_id && p.source_question_id === post.source_question_id)) })).filter((x): x is { post: Question; pre: Question } => !!x.pre);
  const preIds = new Set(linked.map((l) => l.pre.id)), postIds = new Set(linked.map((l) => l.post.id));
  const score = (ids: Set<string>) => {
    const m = new Map<string, { a: number; c: number }>();
    for (const r of rs) if (r.seq === 1 && r.participant_id && ids.has(r.question_id)) { const e = m.get(r.participant_id) ?? { a: 0, c: 0 }; e.a++; if (r.is_correct) e.c++; m.set(r.participant_id, e); }
    return m;
  };
  const a = score(preIds), b = score(postIds);
  const pairs = [...a].filter(([pid]) => b.has(pid)).map(([pid, x]) => { const y = b.get(pid)!; const pre = x.c / linked.length, post = y.c / linked.length; return { participant_id: pid, pre, post, gain: post - pre }; });
  const mean = (xs: number[]) => (xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null);
  const meanPre = mean(pairs.map((p) => p.pre)), meanPost = mean(pairs.map((p) => p.post));
  const rate = (qid: string) => { const f = rs.filter((r) => r.question_id === qid && r.seq === 1 && r.is_correct !== null); return f.length ? f.filter((r) => r.is_correct).length / f.length : null; };
  return {
    pairs, meanPre, meanPost,
    gainPoints: meanPre !== null && meanPost !== null ? meanPost - meanPre : null,
    improvementPct: meanPre && meanPost !== null ? (meanPost - meanPre) / meanPre : null,
    questions: linked.map(({ pre, post }) => { const pr = rate(pre.id), po = rate(post.id); return { pre, post, preRate: pr, postRate: po, delta: pr !== null && po !== null ? po - pr : null }; }),
  };
}

/** Mean of linked Likert or rating items across rounds, to show change between assessment periods. */
export function scaleChange(ds: Dataset, rs: Resp[]) {
  const out: { prompt: string; rows: { round: string; mean: number | null; n: number }[] }[] = [];
  const scaleQs = ds.questions.filter((q) => q.type === "likert" || q.type === "rating");
  const groups = new Map<string, Question[]>();
  for (const q of scaleQs) { const k = q.source_question_id ?? q.id; const root = scaleQs.find((x) => x.id === k)?.id ?? k; groups.set(root, [...(groups.get(root) ?? []), q]); }
  for (const qs of groups.values()) {
    if (qs.length < 2) continue;
    out.push({ prompt: qs[0].prompt, rows: qs.map((q) => { const v = rs.filter((r) => r.question_id === q.id && r.seq === 1).map((r) => r.answer as number); return { round: ds.rounds.find((r) => r.id === q.round_id)?.title ?? "", mean: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null, n: v.length }; }) });
  }
  return out;
}

export function participation(ds: Dataset, rs: Resp[], f: ReturnType<typeof applyFilter>) {
  const joined = f.participants.size;
  const responders = new Set(rs.filter((r) => r.participant_id).map((r) => r.participant_id!));
  const scorableOrAll = ds.questions.length;
  const answeredByPerson = new Map<string, Set<string>>();
  for (const r of rs) if (r.participant_id) { if (!answeredByPerson.has(r.participant_id)) answeredByPerson.set(r.participant_id, new Set()); answeredByPerson.get(r.participant_id)!.add(r.question_id); }
  const completion = joined && scorableOrAll ? [...f.participants].reduce((s, p) => s + (answeredByPerson.get(p)?.size ?? 0), 0) / (joined * scorableOrAll) : null;
  return { joined, responders: responders.size, rate: joined ? responders.size / joined : null, completion };
}

export function byGroup(ds: Dataset, f: ReturnType<typeof applyFilter>, rs: Resp[], fieldId: string) {
  const attr = new Map(ds.attributes.filter((a) => a.field_id === fieldId).map((a) => [a.participant_id, a.value]));
  const groups = new Map<string, { joined: number; responded: number; correct: number; scored: number }>();
  const responders = new Set(rs.map((r) => r.participant_id).filter(Boolean) as string[]);
  for (const p of f.participants) { const g = attr.get(p) ?? "(tidak diisi)"; const e = groups.get(g) ?? { joined: 0, responded: 0, correct: 0, scored: 0 }; e.joined++; if (responders.has(p)) e.responded++; groups.set(g, e); }
  for (const r of rs) if (r.participant_id && r.seq === 1 && r.is_correct !== null) { const e = groups.get(attr.get(r.participant_id) ?? "(tidak diisi)"); if (e) { e.scored++; if (r.is_correct) e.correct++; } }
  return [...groups].map(([group, e]) => ({ group, ...e, rate: e.joined ? e.responded / e.joined : null, correctRate: e.scored ? e.correct / e.scored : null }));
}

export function answerText(q: Question, a: Answer): string {
  const o = optionsOf(q);
  if (q.type === "geo") return `${(a as any).lat.toFixed(5)},${(a as any).lng.toFixed(5)}`;
  if (q.type === "pin") return `${(a as any).x.toFixed(3)},${(a as any).y.toFixed(3)}`;
  if (q.type === "mcq" || q.type === "image" || q.type === "ynm") return o[a as number] ?? String(a);
  if (q.type === "tf") return a ? "Benar" : "Salah";
  if (q.type === "multi") return (a as number[]).map((i) => o[i]).join("; ");
  if (q.type === "ranking") return (a as number[]).map((i) => o[i]).join(" > ");
  if (q.type === "fib") return (a as string[]).join(" | ");
  if (q.type === "match") return (a as number[]).map((r, i) => `${q.config.pairs?.[i]?.left} = ${q.config.pairs?.[r]?.right}`).join("; ");
  return String(a);
}

// ---- Custom M&E indicators ---------------------------------------------------
export type IndicatorMetric = "correct_rate" | "mean" | "top_box" | "option_share" | "response_rate";
export interface Indicator {
  id: string; name: string; question_id: string | null; metric: IndicatorMetric; param: number | null; target: number; direction: "gte" | "lte";
}
export interface IndicatorResult { value: number | null; n: number; met: boolean | null }

export const METRIC_FOR: Record<IndicatorMetric, (q: Question) => boolean> = {
  correct_rate: (q) => isScorable(q),
  mean: (q) => q.type === "likert" || q.type === "rating",
  top_box: (q) => q.type === "likert" || q.type === "rating",
  option_share: (q) => ["mcq", "image", "ynm", "tf", "multi"].includes(q.type),
  response_rate: () => true,
};

/** Value of one indicator over the (already filtered) responses. Shares are 0..1; `mean` is on the question's own scale. */
export function evalIndicator(ds: Dataset, rs: Resp[], participants: Set<string>, ind: Indicator): IndicatorResult {
  const st = ind.question_id ? questionStats(ds, rs, participants).find((x) => x.q.id === ind.question_id) : undefined;
  let value: number | null = null, n = 0;
  if (ind.metric === "response_rate") {
    if (st) { n = st.responders; value = st.engagement; }
  } else if (st) {
    const sm = st.summary;
    if (ind.metric === "correct_rate") { value = sm.correctRate; n = sm.total; }
    else if (ind.metric === "mean") { value = sm.mean; n = sm.total; }
    else if (ind.metric === "top_box") {
      const min = scaleOf(st.q).min, total = sm.counts.reduce((a, b) => a + b, 0);
      n = total; value = total ? sm.counts.reduce((a, c, i) => (min + i >= (ind.param ?? 0) ? a + c : a), 0) / total : null;
    } else if (ind.metric === "option_share") {
      n = sm.total; value = sm.total ? (sm.counts[ind.param ?? 0] ?? 0) / sm.total : null;
    }
  }
  const met = value === null ? null : ind.direction === "gte" ? value >= ind.target : value <= ind.target;
  return { value, n, met };
}

// ---- Keyword-based code suggestions (no AI, no external service) -------------------
/** Keywords are comma-separated whole words or phrases, case-insensitive. A trailing * matches any ending: "latih*" finds "latihan" and "pelatihan" is not matched (it starts with "pel"). */
export function keywordMatcher(keywords: string): ((text: string) => boolean) | null {
  const parts = keywords.split(",").map((k) => k.trim().toLowerCase()).filter(Boolean).slice(0, 30);
  if (!parts.length) return null;
  const res = parts.map((k) => {
    const prefix = k.endsWith("*");
    const body = (prefix ? k.slice(0, -1) : k).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
    return new RegExp(`(?<![\\p{L}\\p{N}])${body}${prefix ? "[\\p{L}\\p{N}]*" : "(?![\\p{L}\\p{N}])"}`, "iu");
  });
  return (text) => res.some((r) => r.test(text));
}

/** For each response, the codes whose keywords occur in its text and that it does not carry yet. */
export function suggestCodes(
  codebook: { id: string; keywords: string }[], items: { id: string; text: string }[], existing: { response_id: string; code_id: string }[],
): Map<string, string[]> {
  const have = new Set(existing.map((e) => `${e.response_id}:${e.code_id}`));
  const ms = codebook.map((c) => ({ id: c.id, m: keywordMatcher(c.keywords) })).filter((x): x is { id: string; m: (t: string) => boolean } => !!x.m);
  const out = new Map<string, string[]>();
  for (const it of items) {
    const ids = ms.filter((x) => x.m(it.text) && !have.has(`${it.id}:${x.id}`)).map((x) => x.id);
    if (ids.length) out.set(it.id, ids);
  }
  return out;
}

/** Most frequent two-word phrases, to help the facilitator spot themes worth coding. */
export function topPhrases(texts: string[], limit = 12): { text: string; count: number }[] {
  const stop = new Set("dan yang di ke dari untuk dengan pada ini itu atau juga saya kami kita adalah ada tidak akan sudah lebih the a of to".split(" "));
  const counts = new Map<string, number>();
  for (const t of texts) {
    const w = t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    const seen = new Set<string>();
    for (let i = 0; i + 1 < w.length; i++) {
      if (stop.has(w[i]) || stop.has(w[i + 1]) || w[i].length < 3 || w[i + 1].length < 3) continue;
      seen.add(`${w[i]} ${w[i + 1]}`);
    }
    for (const p of seen) counts.set(p, (counts.get(p) ?? 0) + 1);
  }
  return [...counts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([text, count]) => ({ text, count }));
}
