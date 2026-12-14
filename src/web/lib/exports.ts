import { toCsv } from "../../shared/csv";
import writeXlsxFile from "write-excel-file/browser";
import { evalIndicator, answerText, applyFilter, participantScores, participation, prePost, questionStats, type Dataset, type Filter, type Resp } from "../../shared/analytics";

export function download(name: string, text: string | Blob) {
  const url = URL.createObjectURL(text instanceof Blob ? text : new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}

export type Cell = string | number | boolean | null | undefined;
export interface ExportCtx { ds: Dataset; rs: Resp[]; filter: Filter; includeNames: boolean; preRound?: string; postRound?: string }

const codeLabels = (ds: Dataset, rid: string) => ds.codes.filter((x) => x.response_id === rid).map((x) => ds.codebook.find((b) => b.id === x.code_id)?.label ?? "").filter(Boolean).join("; ");

function helpers({ ds, filter }: ExportCtx) {
  const sess = new Map(ds.sessions.map((s) => [s.id, s]));
  const round = new Map(ds.rounds.map((r) => [r.id, r]));
  const qs = new Map(ds.questions.map((q, i) => [q.id, { q, no: i + 1 }]));
  const pn = new Map(ds.participants.map((p) => [p.id, p]));
  const attr = new Map<string, string>();
  for (const a of ds.attributes) attr.set(`${a.participant_id}:${a.field_id}`, a.value);
  const teamName = new Map(ds.teams.map((t) => [t.id, t.name]));
  const teamBy = new Map(ds.sessionParticipants.map((x) => [`${x.session_id}:${x.participant_id}`, x.team_id ? teamName.get(x.team_id) ?? "" : ""]));
  const hasTeams = ds.teams.length > 0;
  const teamOf = (sid: string, pid: string | null) => (pid ? teamBy.get(`${sid}:${pid}`) ?? "" : "");
  const demoCols = ds.demographics.map((d) => d.key);
  const demo = (pid: string | null) => ds.demographics.map((d) => (pid ? attr.get(`${pid}:${d.id}`) ?? "" : ""));
  return { sess, round, qs, pn, demoCols, demo, hasTeams, teamOf, f: applyFilter(ds, [], filter) };
}

/** Each builder returns [filename, csv]. Identifiers (activity, session, participant, question, response) are stable across files. */
export const EXPORTS: { id: string; label: string; hint: string; build: (c: ExportCtx) => [string, Cell[][]] }[] = [
  {
    id: "responses", label: "Jawaban mentah per peserta", hint: "Satu baris per jawaban, dengan kolom demografi. Cocok untuk R, Python, dan SIG.",
    build: (c) => {
      const h = helpers(c); const { rs } = { rs: applyFilter(c.ds, c.rs, c.filter).responses };
      const head = ["response_id", "activity_id", "session_id", "session_code", "round", "question_id", "question_no", "question_type", "question_text", "participant_id", ...(c.includeNames ? ["participant_name"] : []), "answer_seq", "answer_text", "answer_raw", "is_correct", "points", "elapsed_ms", "submitted_at", "codes", "votes", ...(h.hasTeams ? ["team"] : []), ...h.demoCols];
      const rows = rs.map((r) => { const { q, no } = h.qs.get(r.question_id)!; const p = r.participant_id ? h.pn.get(r.participant_id) : null;
        return [r.id, c.ds.activity.id, r.session_id, h.sess.get(r.session_id)?.join_code, h.round.get(q.round_id)?.title, q.id, no, q.type, q.prompt, r.participant_id, ...(c.includeNames ? [p?.full_name ?? p?.nickname ?? ""] : []), r.seq, answerText(q, r.answer), JSON.stringify(r.answer), r.is_correct === null ? "" : r.is_correct ? 1 : 0, r.points, r.elapsed_ms, r.submitted_at, codeLabels(c.ds, r.id), c.ds.votes.find((v) => v.response_id === r.id)?.n ?? "", ...(h.hasTeams ? [h.teamOf(r.session_id, r.participant_id)] : []), ...h.demo(r.participant_id)]; });
      return ["jawaban_mentah.csv", ([head, ...rows])];
    },
  },
  {
    id: "questions", label: "Ringkasan per pertanyaan", hint: "Jumlah penjawab, persentase benar, rata-rata skala, dan sebaran jawaban.",
    build: (c) => {
      const f = applyFilter(c.ds, c.rs, c.filter);
      const rows = questionStats(c.ds, f.responses, f.participants).map((s, i) => [s.q.id, i + 1, s.roundTitle, s.q.type, s.q.prompt, s.responders, s.engagement === null ? "" : s.engagement.toFixed(4), s.summary.correctRate === null ? "" : s.summary.correctRate.toFixed(4), s.summary.mean === null ? "" : s.summary.mean.toFixed(3), s.summary.labels.length ? JSON.stringify(Object.fromEntries(s.summary.labels.map((l, k) => [l, s.summary.counts[k]]))) : ""]);
      return ["ringkasan_pertanyaan.csv", ([["question_id", "question_no", "round", "type", "text", "responders", "engagement_rate", "correct_rate", "mean", "distribution_json"], ...rows])];
    },
  },
  {
    id: "scores", label: "Skor penilaian peserta", hint: "Jumlah benar, persentase, dan poin per peserta.",
    build: (c) => {
      const h = helpers(c); const f = applyFilter(c.ds, c.rs, c.filter);
      const rows = participantScores(c.ds, f.responses).map((s) => [s.participant_id, ...(c.includeNames ? [h.pn.get(s.participant_id)?.full_name ?? h.pn.get(s.participant_id)?.nickname ?? ""] : []), s.answered, s.correct, s.pct === null ? "" : s.pct.toFixed(4), s.points, ...(h.hasTeams ? [c.ds.sessionParticipants.filter((x) => x.participant_id === s.participant_id).map((x) => h.teamOf(x.session_id, x.participant_id)).find(Boolean) ?? ""] : []), ...h.demo(s.participant_id)]);
      return ["skor_peserta.csv", ([["participant_id", ...(c.includeNames ? ["participant_name"] : []), "scored_answered", "correct", "percent_correct", "points", ...(h.hasTeams ? ["team"] : []), ...h.demoCols], ...rows])];
    },
  },
  {
    id: "prepost", label: "Perbandingan pre-test dan post-test", hint: "Skor per peserta yang mengikuti keduanya, dan tingkat benar per pertanyaan.",
    build: (c) => {
      const pre = c.preRound ?? c.ds.rounds.find((r) => r.kind === "pre")?.id, post = c.postRound ?? c.ds.rounds.find((r) => r.kind === "post")?.id;
      if (!pre || !post) return ["pre_post.csv", ([["pesan"], ["Aktivitas ini belum memiliki putaran pre-test dan post-test."]])];
      const h = helpers(c); const f = applyFilter(c.ds, c.rs, { ...c.filter, roundId: undefined, sessionId: undefined }); const pp = prePost(c.ds, f.responses, pre, post);
      const a = pp.pairs.map((p) => ["peserta", p.participant_id, ...(c.includeNames ? [h.pn.get(p.participant_id)?.full_name ?? h.pn.get(p.participant_id)?.nickname ?? ""] : []), p.pre.toFixed(4), p.post.toFixed(4), p.gain.toFixed(4), ...h.demo(p.participant_id)]);
      const b = pp.questions.map((x) => ["pertanyaan", x.post.id, x.post.prompt, x.preRate?.toFixed(4) ?? "", x.postRate?.toFixed(4) ?? "", x.delta?.toFixed(4) ?? ""]);
      return ["pre_post.csv", ([["level", "id", ...(c.includeNames ? ["nama_atau_teks"] : ["teks"]), "pre", "post", "selisih", ...h.demoCols], ...a, ...b])];
    },
  },
  {
    id: "demographics", label: "Ringkasan demografi", hint: "Jumlah peserta per kategori demografi.",
    build: (c) => {
      const f = applyFilter(c.ds, c.rs, c.filter); const rows: (string | number)[][] = [];
      for (const d of c.ds.demographics) { const m = new Map<string, number>(); for (const p of f.participants) m.set(c.ds.attributes.find((a) => a.participant_id === p && a.field_id === d.id)?.value ?? "(tidak diisi)", 0); for (const p of f.participants) { const v = c.ds.attributes.find((a) => a.participant_id === p && a.field_id === d.id)?.value ?? "(tidak diisi)"; m.set(v, (m.get(v) ?? 0) + 1); } for (const [v, n] of m) rows.push([d.key, d.label, v, n]); }
      return ["ringkasan_demografi.csv", ([["field_key", "field_label", "value", "participants"], ...rows])];
    },
  },
  {
    id: "attendance", label: "Catatan kehadiran sesi", hint: "Siapa bergabung di sesi mana, dan berapa pertanyaan yang dijawab.",
    build: (c) => {
      const h = helpers(c); const f = applyFilter(c.ds, c.rs, c.filter);
      const answered = new Map<string, Set<string>>(); for (const r of f.responses) if (r.participant_id) { const k = `${r.session_id}:${r.participant_id}`; if (!answered.has(k)) answered.set(k, new Set()); answered.get(k)!.add(r.question_id); }
      const rows = c.ds.sessionParticipants.filter((x) => f.sessions.has(x.session_id) && f.participants.has(x.participant_id)).map((x) => [x.session_id, h.sess.get(x.session_id)?.join_code, x.participant_id, ...(c.includeNames ? [h.pn.get(x.participant_id)?.full_name ?? h.pn.get(x.participant_id)?.nickname ?? ""] : []), x.joined_at, answered.get(`${x.session_id}:${x.participant_id}`)?.size ?? 0, ...(h.hasTeams ? [h.teamOf(x.session_id, x.participant_id)] : [])]);
      return ["kehadiran_sesi.csv", ([["session_id", "session_code", "participant_id", ...(c.includeNames ? ["participant_name"] : []), "joined_at", "questions_answered", ...(h.hasTeams ? ["team"] : [])], ...rows])];
    },
  },
  {
    id: "indicators", label: "Capaian indikator M&E", hint: "Nilai, target, dan status tiap indikator pada filter yang aktif.",
    build: (c) => {
      const f = applyFilter(c.ds, c.rs, c.filter);
      const rows = c.ds.indicators.map((i) => { const r = evalIndicator(c.ds, f.responses, f.participants, i); const qn = i.question_id ? c.ds.questions.findIndex((q) => q.id === i.question_id) + 1 : ""; return [i.id, i.name, i.metric, i.question_id, qn, i.param, i.direction, i.target, r.value === null ? "" : r.value.toFixed(4), r.n, r.met === null ? "" : r.met ? "tercapai" : "belum_tercapai"]; });
      return ["indikator_me.csv", [["indicator_id", "name", "metric", "question_id", "question_no", "param", "direction", "target", "value", "n", "status"], ...rows]];
    },
  },
  {
    id: "summary", label: "Ringkasan aktivitas", hint: "Angka kunci aktivitas dalam satu berkas.",
    build: (c) => {
      const f = applyFilter(c.ds, c.rs, c.filter); const p = participation(c.ds, f.responses, f); const sc = participantScores(c.ds, f.responses);
      const mean = sc.length ? sc.reduce((s, x) => s + (x.pct ?? 0), 0) / sc.length : null;
      return ["ringkasan_aktivitas.csv", ([["indikator", "nilai"], ["activity_id", c.ds.activity.id], ["judul", c.ds.activity.title], ["jumlah_sesi", f.sessions.size], ["peserta_bergabung", p.joined], ["peserta_menjawab", p.responders], ["tingkat_partisipasi", p.rate?.toFixed(4) ?? ""], ["kelengkapan_jawaban", p.completion?.toFixed(4) ?? ""], ["jumlah_jawaban", f.responses.length], ["rata_rata_skor_pengetahuan", mean?.toFixed(4) ?? ""]])];
    },
  },
];

export const csvOf = (c: ExportCtx, id: string): [string, string] => {
  const [name, rows] = EXPORTS.find((e) => e.id === id)!.build(c);
  return [name, toCsv(rows)];
};

const SHEET_NAMES: Record<string, string> = { responses: "Jawaban", questions: "Per pertanyaan", scores: "Skor", prepost: "Pre-Post", demographics: "Demografi", attendance: "Kehadiran", summary: "Ringkasan", indicators: "Indikator" };

/** One workbook, one sheet per export. Text cells stay text (no formula evaluation). */
export async function buildWorkbook(c: ExportCtx): Promise<Blob> {
  const sheets = EXPORTS.map((e) => {
    const [, rows] = e.build(c);
    const data = rows.map((r, i) => r.map((v) => {
      if (v === null || v === undefined || v === "") return null;
      const isNum = typeof v === "number";
      return isNum ? { value: v } : i === 0 ? { value: String(v), fontWeight: "bold" as const } : { value: String(v) };
    }));
    return { data: data as any, sheet: SHEET_NAMES[e.id] ?? e.id };
  });
  return await writeXlsxFile(sheets as any).toBlob();
}

/** GeoJSON of all "Lokasi di peta" answers, one Feature per submitted location. Participant names are never included. */
export function buildGeoJson(c: ExportCtx): [string, string] | null {
  const f = applyFilter(c.ds, c.rs, c.filter);
  const qn = new Map(c.ds.questions.map((q, i) => [q.id, { q, n: i + 1 }]));
  const features = f.responses.filter((r) => qn.get(r.question_id)?.q.type === "geo").map((r) => {
    const g = r.answer as { lat: number; lng: number };
    return { type: "Feature", geometry: { type: "Point", coordinates: [g.lng, g.lat] }, properties: { response_id: r.id, question_no: qn.get(r.question_id)!.n, question: qn.get(r.question_id)!.q.prompt, session_id: r.session_id, submitted_at: r.submitted_at } };
  });
  return features.length ? ["lokasi_peta.geojson", JSON.stringify({ type: "FeatureCollection", features }, null, 2)] : null;
}
