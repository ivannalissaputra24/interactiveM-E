import { describe, expect, it } from "vitest";
import { computePoints, isCorrect, summarize, validateAnswer, type Question } from "../src/shared/questions";
import { evalIndicator, keywordMatcher, suggestCodes, topPhrases, prePost, participantScores, applyFilter, type Dataset, type Resp } from "../src/shared/analytics";
import { toCsv } from "../src/shared/csv";

const q = (o: Partial<Question>): Question => ({ id: "q", round_id: "r", position: 1, type: "mcq", prompt: "P", config: { options: ["a", "b", "c"] }, correct: 1, points: 100, time_limit_s: 20, required: true, shuffle: false, anonymous: false, max_responses: 1, explanation: null, media_url: null, source_question_id: null, ...o });

describe("validation", () => {
  it("rejects out-of-range and wrong-typed answers", () => {
    expect(validateAnswer(q({}), 5)).not.toBeNull();
    expect(validateAnswer(q({}), "1")).not.toBeNull();
    expect(validateAnswer(q({}), 2)).toBeNull();
    expect(validateAnswer(q({ type: "multi", correct: [0] }), [])).not.toBeNull();
    expect(validateAnswer(q({ type: "multi", correct: [0] }), [0, 0])).not.toBeNull();
    expect(validateAnswer(q({ type: "ranking", correct: null }), [0, 1])).not.toBeNull();
    expect(validateAnswer(q({ type: "ranking", correct: null }), [2, 0, 1])).toBeNull();
    expect(validateAnswer(q({ type: "likert", config: { scaleMin: 1, scaleMax: 5 }, correct: null }), 6)).not.toBeNull();
    expect(validateAnswer(q({ type: "open", correct: null }), "   ")).not.toBeNull();
  });
});

describe("scoring", () => {
  it("grades each type", () => {
    expect(isCorrect(q({}), 1)).toBe(true);
    expect(isCorrect(q({ type: "multi", correct: [0, 2] }), [2, 0])).toBe(true);
    expect(isCorrect(q({ type: "multi", correct: [0, 2] }), [0])).toBe(false);
    expect(isCorrect(q({ type: "short", correct: ["Jakarta"] }), "  jakarta ")).toBe(true);
    expect(isCorrect(q({ type: "tf", correct: false }), false)).toBe(true);
    expect(isCorrect(q({ type: "ranking", correct: [0, 1, 2] }), [0, 2, 1])).toBe(false);
    expect(isCorrect(q({ type: "likert", correct: null }), 3)).toBeNull();
    expect(isCorrect(q({ correct: null }), 1)).toBeNull(); // polls are not graded
  });
  it("applies time and streak bonuses only when enabled, and never to wrong answers", () => {
    const base = { correct: true, elapsedMs: 0, streak: 0, timeBonus: false, streakBonus: false };
    expect(computePoints(q({}), base)).toBe(100);
    expect(computePoints(q({}), { ...base, timeBonus: true })).toBe(150);
    expect(computePoints(q({}), { ...base, timeBonus: true, elapsedMs: 20000 })).toBe(100);
    expect(computePoints(q({}), { ...base, streak: 9, streakBonus: true })).toBe(150);
    expect(computePoints(q({}), { ...base, correct: false, timeBonus: true })).toBe(0);
  });
});

describe("summaries", () => {
  it("counts options, scale means and words", () => {
    const s = summarize(q({}), [{ participant_id: "a", answer: 1, is_correct: true }, { participant_id: "b", answer: 0, is_correct: false }, { participant_id: "c", answer: 1, is_correct: true }]);
    expect(s.counts).toEqual([1, 2, 0]); expect(s.correctRate).toBeCloseTo(2 / 3);
    const l = summarize(q({ type: "likert", config: { scaleMin: 1, scaleMax: 5 }, correct: null }), [2, 4, 5].map((v) => ({ participant_id: null, answer: v, is_correct: null })));
    expect(l.mean).toBeCloseTo(11 / 3); expect(l.counts).toEqual([0, 1, 0, 1, 1]);
    const w = summarize(q({ type: "wordcloud", correct: null }), ["Seru", "seru ", "Baik"].map((v) => ({ participant_id: "x", answer: v, is_correct: null })));
    expect(w.words[0]).toEqual({ text: "seru", count: 2 });
  });
});

describe("pre/post analysis", () => {
  const preQ = q({ id: "pre1", round_id: "pre" });
  const postQ = q({ id: "post1", round_id: "post", source_question_id: "pre1" });
  const ds = { activity: { id: "a", title: "T", identity_mode: "nickname" }, rounds: [{ id: "pre", kind: "pre", title: "Pre", position: 1 }, { id: "post", kind: "post", title: "Post", position: 2 }], questions: [preQ, postQ], sessions: [{ id: "s1", round_id: "pre", join_code: "A", status: "ended", started_at: null, ended_at: null }, { id: "s2", round_id: "post", join_code: "B", status: "ended", started_at: null, ended_at: null }], participants: [], sessionParticipants: ["p1", "p2"].flatMap((p) => ["s1", "s2"].map((s) => ({ session_id: s, participant_id: p, joined_at: "" }))), demographics: [], attributes: [], teams: [], indicators: [], votes: [], codebook: [], codes: [] } as unknown as Dataset;
  const r = (id: string, session: string, question: string, pid: string, ok: boolean): Resp => ({ id, session_id: session, question_id: question, participant_id: pid, seq: 1, answer: 1, is_correct: ok, points: 0, elapsed_ms: 0, submitted_at: "" });
  const rs = [r("1", "s1", "pre1", "p1", false), r("2", "s1", "pre1", "p2", true), r("3", "s2", "post1", "p1", true), r("4", "s2", "post1", "p2", true)];
  it("pairs participants and computes gain and relative improvement", () => {
    const res = prePost(ds, rs, "pre", "post");
    expect(res.pairs).toHaveLength(2); expect(res.meanPre).toBe(0.5); expect(res.meanPost).toBe(1);
    expect(res.gainPoints).toBe(0.5); expect(res.improvementPct).toBe(1);
    expect(res.questions[0].delta).toBe(0.5);
  });
  it("scores each question once even when answered twice", () => {
    const dup = [...rs, { ...r("5", "s1", "pre1", "p1", true), seq: 2 }];
    expect(participantScores(ds, dup, "pre").find((x) => x.participant_id === "p1")!.correct).toBe(0);
  });
  it("filters by session", () => { expect(applyFilter(ds, rs, { sessionId: "s1" }).responses).toHaveLength(2); });
});

describe("csv", () => {
  it("quotes, and neutralises spreadsheet formulas", () => {
    const out = toCsv([["a", 'b"c', "x,y"], ["=SUM(A1)", "-5", "@cmd"]]);
    expect(out).toContain('"b""c"'); expect(out).toContain('"x,y"'); expect(out).toContain("'=SUM(A1)"); expect(out).toContain(",-5,"); expect(out).toContain("'@cmd");
  });
});

describe("fib dan match", () => {
  const base = { id: "q", round_id: "r", position: 0, prompt: "Ibu kota ___ adalah ___.", config: {}, points: 100, time_limit_s: null, required: true, shuffle: false, anonymous: false, max_responses: 1, explanation: null, media_url: null, source_question_id: null } as any;
  it("fib: semua bagian harus benar, huruf besar kecil diabaikan, jawaban alternatif diterima", () => {
    const q = { ...base, type: "fib", correct: [["Indonesia"], ["Jakarta", "DKI Jakarta"]] };
    expect(validateAnswer(q, ["a"])).not.toBeNull();
    expect(validateAnswer(q, ["indonesia", "dki jakarta"])).toBeNull();
    expect(isCorrect(q, [" indonesia ", "DKI JAKARTA"])).toBe(true);
    expect(isCorrect(q, ["indonesia", "bandung"])).toBe(false);
  });
  it("match: hanya identitas yang benar, panjang jawaban divalidasi", () => {
    const q = { ...base, type: "match", prompt: "Pasangkan", config: { pairs: [{ left: "a", right: "1" }, { left: "b", right: "2" }] }, correct: [0, 1] };
    expect(validateAnswer(q, [0])).not.toBeNull();
    expect(validateAnswer(q, [0, 5])).not.toBeNull();
    expect(isCorrect(q, [0, 1])).toBe(true);
    expect(isCorrect(q, [1, 0])).toBe(false);
    expect(summarize(q, [{ answer: [0, 1], is_correct: true }, { answer: [1, 0], is_correct: false }] as any).counts).toEqual([1, 1]);
  });
});

describe("indikator M&E", () => {
  const likert = q({ id: "L", type: "likert", config: { scaleMin: 1, scaleMax: 5 }, correct: null, anonymous: false });
  const mcq = q({ id: "M" });
  const ds = { activity: { id: "a", title: "T", identity_mode: "nickname" }, rounds: [{ id: "r", kind: "standalone", title: "R", position: 1 }], questions: [likert, mcq], sessions: [], participants: [], sessionParticipants: [], demographics: [], attributes: [], teams: [], indicators: [], votes: [], codebook: [], codes: [] } as unknown as Dataset;
  const r = (qid: string, pid: string, answer: any, ok: boolean | null = null): Resp => ({ id: qid + pid, session_id: "s", question_id: qid, participant_id: pid, seq: 1, answer, is_correct: ok, points: 0, elapsed_ms: 0, submitted_at: "" });
  const rs = [r("L", "1", 5), r("L", "2", 4), r("L", "3", 2), r("L", "4", 3), r("M", "1", 1, true), r("M", "2", 1, true), r("M", "3", 0, false), r("M", "4", 2, false)];
  const ps = new Set(["1", "2", "3", "4", "5"]);
  const ind = (o: any) => ({ id: "i", name: "n", question_id: "M", metric: "correct_rate", param: null, target: 0.5, direction: "gte", ...o });
  it("menghitung tiap jenis ukuran dan statusnya", () => {
    expect(evalIndicator(ds, rs, ps, ind({}))).toMatchObject({ value: 0.5, n: 4, met: true });
    expect(evalIndicator(ds, rs, ps, ind({ target: 0.6 })).met).toBe(false);
    expect(evalIndicator(ds, rs, ps, ind({ question_id: "L", metric: "mean", target: 4 }))).toMatchObject({ value: 3.5, met: false });
    expect(evalIndicator(ds, rs, ps, ind({ question_id: "L", metric: "top_box", param: 4, target: 0.5 }))).toMatchObject({ value: 0.5, n: 4, met: true });
    expect(evalIndicator(ds, rs, ps, ind({ metric: "option_share", param: 1, target: 0.5 })).value).toBe(0.5);
    expect(evalIndicator(ds, rs, ps, ind({ metric: "response_rate", target: 0.9 }))).toMatchObject({ value: 0.8, met: false });
    expect(evalIndicator(ds, rs, ps, ind({ metric: "correct_rate", direction: "lte", target: 0.5 })).met).toBe(true);
  });
  it("tanpa data statusnya tidak dinilai", () => {
    expect(evalIndicator(ds, [], ps, ind({})).met).toBeNull();
  });
});

describe("image, pin, qna", () => {
  const base = { id: "q", round_id: "r", position: 0, prompt: "P", config: {}, points: 100, time_limit_s: null, required: true, shuffle: false, anonymous: false, max_responses: 1, explanation: null, media_url: "https://x/y.png", source_question_id: null } as any;
  it("pilihan gambar dinilai seperti pilihan ganda", () => {
    const qi = { ...base, type: "image", config: { options: ["a", "b"], images: ["https://x/1", "https://x/2"] }, correct: 1 };
    expect(validateAnswer(qi, 2)).not.toBeNull();
    expect(isCorrect(qi, 1)).toBe(true);
    expect(isCorrect(qi, 0)).toBe(false);
  });
  it("pin hanya menerima titik 0..1 dan tidak dinilai", () => {
    const qp = { ...base, type: "pin", correct: null };
    expect(validateAnswer(qp, { x: 0.5, y: 1 })).toBeNull();
    expect(validateAnswer(qp, { x: 1.2, y: 0 })).not.toBeNull();
    expect(validateAnswer(qp, [0.5, 0.5])).not.toBeNull();
    expect(validateAnswer(qp, null)).not.toBeNull();
    expect(isCorrect(qp, { x: 0.5, y: 0.5 })).toBeNull();
    expect(summarize(qp, [{ answer: { x: 0.1, y: 0.2 }, is_correct: null }] as any).pins).toEqual([{ x: 0.1, y: 0.2 }]);
  });
  it("tanya jawab menolak teks kosong", () => {
    expect(validateAnswer({ ...base, type: "qna" }, "  ")).not.toBeNull();
    expect(validateAnswer({ ...base, type: "qna" }, "Kapan?")).toBeNull();
  });
});

describe("saran kode berbasis kata kunci", () => {
  it("mencocokkan kata utuh, frasa, dan awalan tanpa membedakan huruf besar", () => {
    const m = keywordMatcher("waktu, tidak jelas, latih*")!;
    expect(m("Waktunya kurang")).toBe(false);          // "waktu" is not a whole word here
    expect(m("Kurang WAKTU untuk praktik")).toBe(true);
    expect(m("Penjelasannya tidak   jelas")).toBe(true); // phrase, spacing tolerant
    expect(m("Latihan soal bagus")).toBe(true);        // prefix
    expect(m("pelatihan bagus")).toBe(false);
    expect(keywordMatcher("  , ")).toBeNull();
  });
  it("tidak menyarankan kode yang sudah dipasang dan memperlakukan karakter khusus sebagai teks", () => {
    const cb = [{ id: "c1", keywords: "a+b" }, { id: "c2", keywords: "materi" }];
    const items = [{ id: "r1", text: "materi bagus" }, { id: "r2", text: "a+b benar" }, { id: "r3", text: "aab" }];
    const s = suggestCodes(cb, items, [{ response_id: "r1", code_id: "c2" }]);
    expect(s.get("r1")).toBeUndefined();
    expect(s.get("r2")).toEqual(["c1"]);
    expect(s.has("r3")).toBe(false);
  });
  it("frasa teratas hanya yang muncul di minimal dua jawaban berbeda", () => {
    const p = topPhrases(["waktu praktik kurang", "praktik kurang lama", "materi bagus", "waktu praktik singkat"]);
    expect(p).toEqual([{ text: "praktik kurang", count: 2 }, { text: "waktu praktik", count: 2 }]);
    expect(p.some((x) => x.text === "materi bagus")).toBe(false);
  });
});

describe("geo", () => {
  const base = { id: "q", round_id: "r", position: 0, prompt: "P", config: {}, points: 100, time_limit_s: null, required: true, shuffle: false, anonymous: false, max_responses: 1, explanation: null, media_url: "https://x/y.png", source_question_id: null } as any;
  const qg = { ...base, type: "geo", correct: null };
  it("menerima lokasi valid dan menolak yang di luar rentang", () => {
    expect(validateAnswer(qg, { lat: -6.2, lng: 106.8 })).toBeNull();
    expect(validateAnswer(qg, { lat: 91, lng: 0 })).not.toBeNull();
    expect(validateAnswer(qg, { lat: 0, lng: 181 })).not.toBeNull();
    expect(validateAnswer(qg, { lat: "a", lng: 1 })).not.toBeNull();
    expect(validateAnswer(qg, null)).not.toBeNull();
  });
  it("ringkasan mengumpulkan titik dan tidak dinilai", () => {
    const s = summarize(qg, [{ answer: { lat: 1, lng: 2 }, is_correct: null }] as any);
    expect(s.geo).toEqual([{ lat: 1, lng: 2 }]);
  });
});
