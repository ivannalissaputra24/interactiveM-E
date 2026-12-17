import { DurableObject } from "cloudflare:workers";
import type { Env } from "./env";
import { newId, nowIso, sha256Hex } from "./util";
import {
  computePoints, isCorrect, isScorable, publicQuestion, summarize, validateAnswer,
  type Answer, type Question, type QuestionConfig, type QuestionType,
} from "../shared/questions";
import {
  parseSettings, type ActivitySettings, type ClientMsg, type HostCmd, type LeaderRow, type RoomState, type ServerMsg, type TeamRow,
} from "../shared/messages";

interface Core {
  sessionId: string;
  code: string;
  title: string;
  salt: string;
  status: "lobby" | "live" | "ended";
  mode: "live" | "survey";
  experienceMode: "fgd" | "game";
  qIndex: number;
  qState: "idle" | "open" | "closed";
  openedAt: number | null;
  closesAt: number | null;
  resultsVisible: boolean;
  nextFlushAt: number | null;
  settings: ActivitySettings;
  questions: Question[];
}

interface Att { role: "host" | "participant"; pid?: string }

const GRACE_MS = 1500;      // network slack after a timer expires
const FLUSH_DELAY_MS = 3000;
const FLUSH_RETRY_MS = 30000;
// Free-plan Workers allow ~50 D1 queries per invocation, so each flush pass stays well under it:
// rows go in multi-row INSERTs (D1 allows 100 bound parameters per statement = 7 rows of 14 columns).
const ROWS_PER_STMT = 7;
const STMTS_PER_PASS = 40;
const FLUSH_CONTINUE_MS = 500;

/**
 * One instance per live session. Responses are written to this object's SQLite storage
 * before the sender is acknowledged (write-ahead), then copied to D1 in batches.
 */
export class SessionRoom extends DurableObject<Env> {
  private core: Core | null = null;
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS participants (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 0,
          streak INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS responses (
          id TEXT PRIMARY KEY, question_id TEXT NOT NULL, participant_id TEXT, dedupe_key TEXT NOT NULL,
          seq INTEGER NOT NULL, answer_json TEXT NOT NULL, answer_text TEXT, is_correct INTEGER,
          points INTEGER NOT NULL, elapsed_ms INTEGER, client_request_id TEXT NOT NULL UNIQUE,
          submitted_at TEXT NOT NULL, synced INTEGER NOT NULL DEFAULT 0,
          UNIQUE (question_id, dedupe_key, seq));
        -- Which participants answered an anonymous question (no answer content, never sent to D1).
        CREATE TABLE IF NOT EXISTS anon_answered (question_id TEXT NOT NULL, participant_id TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (question_id, participant_id));
        CREATE TABLE IF NOT EXISTS votes (response_id TEXT NOT NULL, participant_id TEXT NOT NULL, voted_at TEXT NOT NULL, synced INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (response_id, participant_id));
        CREATE INDEX IF NOT EXISTS idx_r_q ON responses(question_id);
        CREATE INDEX IF NOT EXISTS idx_r_unsynced ON responses(synced);
      `);
      try { this.sql.exec("ALTER TABLE participants ADD COLUMN team TEXT"); } catch { /* column already exists */ }
      const row = this.sql.exec("SELECT v FROM meta WHERE k = 'core'").toArray()[0];
      if (row) this.core = JSON.parse(row.v as string);
    });
  }

  // ---- entry ---------------------------------------------------------------
  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    const sessionId = request.headers.get("x-session-id")!;
    const role = request.headers.get("x-role") as Att["role"];
    const pid = request.headers.get("x-pid") ?? undefined;
    const pname = decodeURIComponent(request.headers.get("x-pname") ?? "");
    const pteam = decodeURIComponent(request.headers.get("x-pteam") ?? "");
    if (!this.core) await this.loadFromD1(sessionId);
    if (!this.core) return new Response("Sesi tidak ditemukan", { status: 404 });
    // Self-heal: responses saved here but not yet copied to D1 (e.g. after a crash) are flushed as soon as the object wakes.
    if (!this.core.nextFlushAt && (await this.pendingCount()) > 0) {
      this.core.nextFlushAt = Date.now() + FLUSH_CONTINUE_MS; this.save(); await this.reschedule();
    }
    if (role === "participant" && pid) {
      this.sql.exec("INSERT INTO participants (id, name, team) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, team = excluded.team", pid, pname || "Peserta", pteam || null);
    }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ role, pid } satisfies Att);
    this.send(pair[1], { t: "state", state: this.stateFor({ role, pid }) });
    if (role === "participant") this.pushHosts(); // participant count changed
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private async loadFromD1(sessionId: string) {
    const s = await this.env.DB.prepare(
      `SELECT s.id, s.join_code, s.status, s.mode, s.experience_mode, s.round_id, s.results_visible, a.title, a.settings_json
       FROM sessions s JOIN activities a ON a.id = s.activity_id WHERE s.id = ?`,
    ).bind(sessionId).first<any>();
    if (!s) return;
    const qs = await this.env.DB.prepare("SELECT * FROM questions WHERE round_id = ? ORDER BY position").bind(s.round_id).all<any>();
    const questions: Question[] = qs.results.map((r) => ({
      id: r.id, round_id: r.round_id, position: r.position, type: r.type as QuestionType, prompt: r.prompt,
      config: JSON.parse(r.config_json) as QuestionConfig,
      correct: r.correct_json ? JSON.parse(r.correct_json) : null,
      points: r.points, time_limit_s: r.time_limit_s, required: !!r.required, shuffle: !!r.shuffle,
      anonymous: !!r.anonymous, max_responses: r.max_responses, explanation: r.explanation,
      media_url: r.media_url, source_question_id: r.source_question_id,
    }));
    this.core = {
      sessionId, code: s.join_code, title: s.title, salt: crypto.randomUUID(),
      status: s.status === "ended" ? "ended" : s.status === "live" ? "live" : "lobby",
      mode: s.mode === "survey" ? "survey" : "live",
      experienceMode: s.experience_mode === "game" ? "game" : "fgd",
      qIndex: s.status === "live" ? 0 : -1, qState: "idle", openedAt: null, closesAt: null,
      resultsVisible: !!s.results_visible, nextFlushAt: null,
      settings: parseSettings(s.settings_json), questions,
    };
    this.save();
  }

  private save() {
    this.sql.exec("INSERT INTO meta (k, v) VALUES ('core', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", JSON.stringify(this.core));
  }

  // ---- websocket handlers ----------------------------------------------------
  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const c = this.core;
    if (!c || typeof raw !== "string") return;
    let msg: ClientMsg;
    try { msg = JSON.parse(raw); } catch { return; }
    const att = ws.deserializeAttachment() as Att;
    if (msg.t === "ping") return this.send(ws, { t: "state", state: this.stateFor(att) });
    if (msg.t === "vote") {
      if (att.role !== "participant" || !att.pid) return;
      return this.handleVote(ws, att.pid, msg.responseId);
    }
    if (msg.t === "answer") {
      if (att.role !== "participant" || !att.pid) return;
      return this.handleAnswer(ws, att.pid, msg);
    }
    if (att.role === "host") await this.handleHost(msg as HostCmd);
  }

  webSocketClose(ws: WebSocket) {
    try { ws.close(1000, "bye"); } catch { /* already closed */ }
    const att = ws.deserializeAttachment() as Att | null;
    if (att?.role === "participant") this.pushHosts();
  }

  // ---- participant answers ---------------------------------------------------
  private async handleAnswer(ws: WebSocket, pid: string, msg: Extract<ClientMsg, { t: "answer" }>) {
    const c = this.core!;
    const reply = (ok: boolean, error?: string, duplicate?: boolean) =>
      this.send(ws, { t: "ack", requestId: msg.requestId, ok, error, duplicate });

    const prior = this.sql.exec("SELECT 1 FROM responses WHERE client_request_id = ?", msg.requestId).toArray();
    if (prior.length) return reply(true, undefined, true); // retry of something already stored

    const survey = c.mode === "survey";
    const q = survey ? c.questions.find((x) => x.id === msg.questionId) : c.questions[c.qIndex];
    if (survey) { if (c.status !== "live" || !q) return reply(false, "Survei sudah ditutup."); }
    else {
      if (c.status !== "live" || !q || q.id !== msg.questionId || c.qState !== "open") return reply(false, "Pertanyaan sudah ditutup.");
      if (c.closesAt && Date.now() > c.closesAt + GRACE_MS) return reply(false, "Waktu habis.");
    }
    const bad = validateAnswer(q, msg.answer);
    if (bad) return reply(false, bad);

    const dedupeKey = await sha256Hex(`${c.salt}:${q.id}:${pid}`);
    const n = this.sql.exec("SELECT COUNT(*) AS n FROM responses WHERE question_id = ? AND dedupe_key = ?", q.id, dedupeKey).one().n as number;
    if (n >= q.max_responses) return reply(false, "Batas jawaban untuk pertanyaan ini sudah tercapai.");

    const g = c.settings.gamification;
    const correct = isCorrect(q, msg.answer);
    const elapsed = !survey && c.openedAt ? Date.now() - c.openedAt : 0;
    const me = this.sql.exec("SELECT streak FROM participants WHERE id = ?", pid).toArray()[0];
    const streak = (me?.streak as number) ?? 0;
    const points = c.experienceMode === "game" && g.enabled && !q.anonymous && !survey
      ? computePoints(q, { correct, elapsedMs: elapsed, streak, timeBonus: g.timeBonus, streakBonus: g.streaks })
      : 0;
    const text = typeof msg.answer === "string" ? msg.answer : null;
    try {
      this.sql.exec(
        `INSERT INTO responses (id, question_id, participant_id, dedupe_key, seq, answer_json, answer_text, is_correct, points, elapsed_ms, client_request_id, submitted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        newId("rsp"), q.id, q.anonymous ? null : pid, dedupeKey, n + 1, JSON.stringify(msg.answer), text,
        correct === null ? null : correct ? 1 : 0, points, elapsed, msg.requestId, nowIso(),
      );
    } catch {
      return reply(true, undefined, true); // unique constraint: a concurrent duplicate
    }
    if (q.anonymous) {
      this.sql.exec("INSERT INTO anon_answered (question_id, participant_id, n) VALUES (?, ?, 1) ON CONFLICT(question_id, participant_id) DO UPDATE SET n = n + 1", q.id, pid);
    }
    if (correct !== null && !q.anonymous) {
      this.sql.exec("UPDATE participants SET points = points + ?, streak = ? WHERE id = ?", points, correct ? streak + 1 : 0, pid);
    }
    if (!c.nextFlushAt) { c.nextFlushAt = Date.now() + FLUSH_DELAY_MS; this.save(); await this.reschedule(); }
    reply(true);
    this.send(ws, { t: "state", state: this.stateFor({ role: "participant", pid }) }); // shows "answer received" and survives reconnects
    this.pushHosts();
  }

  /** Adds one vote on a submitted Q&A question. Idempotent: the same participant voting twice changes nothing. */
  private async handleVote(ws: WebSocket, pid: string, responseId: string) {
    const c = this.core!;
    const q = c.questions[c.qIndex];
    if (c.status !== "live" || !q || q.type !== "qna" || c.qState !== "open" || typeof responseId !== "string") return;
    const target = this.sql.exec("SELECT 1 FROM responses WHERE id = ? AND question_id = ?", responseId, q.id).toArray();
    if (!target.length) return;
    const r = this.sql.exec("INSERT OR IGNORE INTO votes (response_id, participant_id, voted_at) VALUES (?, ?, ?)", responseId, pid, nowIso());
    if (r.rowsWritten > 0 && !c.nextFlushAt) { c.nextFlushAt = Date.now() + FLUSH_DELAY_MS; this.save(); await this.reschedule(); }
    this.send(ws, { t: "state", state: this.stateFor({ role: "participant", pid }) });
    this.pushHosts();
  }

  private surveyAnswered(pid: string | undefined): Record<string, number> {
    if (!pid) return {};
    const out: Record<string, number> = {};
    for (const r of this.sql.exec("SELECT question_id, COUNT(*) AS n FROM responses WHERE participant_id = ? GROUP BY question_id", pid).toArray()) out[r.question_id as string] = r.n as number;
    for (const r of this.sql.exec("SELECT question_id, n FROM anon_answered WHERE participant_id = ?", pid).toArray()) out[r.question_id as string] = r.n as number;
    return out;
  }

  private qnaItems(qid: string, pid: string | undefined) {
    return this.sql.exec(
      `SELECT r.id, r.answer_text AS text, (SELECT COUNT(*) FROM votes v WHERE v.response_id = r.id) AS votes,
              EXISTS (SELECT 1 FROM votes v WHERE v.response_id = r.id AND v.participant_id = ?) AS voted
       FROM responses r WHERE r.question_id = ? ORDER BY votes DESC, r.submitted_at ASC LIMIT 200`, pid ?? "", qid,
    ).toArray().map((r) => ({ id: r.id as string, text: (r.text as string) ?? "", votes: r.votes as number, voted: !!r.voted }));
  }

  // ---- facilitator commands --------------------------------------------------
  private async handleHost(cmd: HostCmd) {
    const c = this.core!;
    if (c.status === "ended") return;
    if (c.mode === "survey" && cmd.t !== "host.end") return; // surveys have no facilitator pacing
    switch (cmd.t) {
      case "host.start":
        if (c.status === "lobby") {
          c.status = "live"; c.qIndex = c.questions.length ? 0 : -1; c.qState = "idle";
          await this.env.DB.prepare("UPDATE sessions SET status='live', started_at=? WHERE id=?").bind(nowIso(), c.sessionId).run();
        }
        break;
      case "host.goto":
        if (c.status !== "live" || cmd.index < 0 || cmd.index >= c.questions.length) return;
        c.qIndex = cmd.index; c.qState = "idle"; c.openedAt = null; c.closesAt = null;
        break;
      case "host.open": {
        const q = c.questions[c.qIndex];
        if (c.status !== "live" || !q || c.qState === "open") return;
        c.qState = "open"; c.openedAt = Date.now();
        const duration = q.time_limit_s ?? (c.experienceMode === "game" ? 30 : null);
        c.closesAt = duration ? c.openedAt + duration * 1000 : null;
        break;
      }
      case "host.close":
        if (c.qState !== "open") return;
        c.qState = "closed"; c.closesAt = null;
        break;
      case "host.reveal":
        c.resultsVisible = cmd.visible;
        await this.env.DB.prepare("UPDATE sessions SET results_visible=? WHERE id=?").bind(cmd.visible ? 1 : 0, c.sessionId).run();
        break;
      case "host.end":
        c.status = "ended"; c.qState = "closed"; c.closesAt = null;
        this.save();
        await this.flush(); // first bounded pass now; any remainder continues on alarms
        await this.env.DB.prepare("UPDATE sessions SET status='ended', ended_at=? WHERE id=?").bind(nowIso(), c.sessionId).run();
        this.pushAll();
        for (const ws of this.ctx.getWebSockets()) this.send(ws, { t: "ended" });
        return;
    }
    this.save();
    await this.reschedule();
    this.pushAll();
  }

  // ---- state projection ------------------------------------------------------
  private currentRows(qid: string) {
    return this.sql.exec("SELECT participant_id, answer_json, is_correct FROM responses WHERE question_id = ?", qid).toArray()
      .map((r) => ({ participant_id: r.participant_id as string | null, answer: JSON.parse(r.answer_json as string) as Answer, is_correct: r.is_correct === null ? null : r.is_correct === 1 }));
  }

  private leaderboard(meId?: string): { rows: LeaderRow[]; myRank: number | null } {
    const ps = this.sql.exec("SELECT id, name, points FROM participants ORDER BY points DESC, name ASC").toArray();
    let myRank: number | null = null;
    const all = ps.map((p, i) => { if (p.id === meId) myRank = i + 1; return { rank: i + 1, name: p.name as string, points: p.points as number, me: p.id === meId }; });
    return { rows: all.slice(0, 5), myRank };
  }

  private teamBoard(myTeam: string | null): TeamRow[] {
    const rows = this.sql.exec("SELECT team AS name, SUM(points) AS total, COUNT(*) AS members FROM participants WHERE team IS NOT NULL GROUP BY team").toArray()
      .map((r) => ({ name: r.name as string, total: r.total as number, members: r.members as number, avg: Math.round(((r.total as number) / (r.members as number)) * 10) / 10 }))
      .sort((a, b) => b.avg - a.avg || a.name.localeCompare(b.name));
    return rows.map((r, i) => ({ rank: i + 1, ...r, mine: r.name === myTeam }));
  }

  private stateFor(att: Att): RoomState {
    const c = this.core!;
    const g = c.settings.gamification;
    const host = att.role === "host";
    const q = c.questions[c.qIndex] ?? null;
    const sockets = this.ctx.getWebSockets();
    const online = sockets.filter((s) => (s.deserializeAttachment() as Att | null)?.role === "participant").length;
    const participantCount = this.sql.exec("SELECT COUNT(*) AS n FROM participants").one().n as number;
    const rows = q ? this.currentRows(q.id) : [];
    const answeredCount = q ? (this.sql.exec("SELECT COUNT(DISTINCT dedupe_key) AS n FROM responses WHERE question_id = ?", q.id).one().n as number) : 0;
    const answeredParticipants = host && q && !q.anonymous ? this.sql.exec(
      `SELECT p.name, COUNT(*) AS answered FROM responses r JOIN participants p ON p.id = r.participant_id WHERE r.question_id = ? AND r.participant_id IS NOT NULL GROUP BY r.participant_id ORDER BY MAX(r.submitted_at) DESC LIMIT 100`, q.id,
    ).toArray().map((r) => ({ name: r.name as string, answered: r.answered as number })) : [];
    const showBoard = c.experienceMode === "game" && g.enabled && g.leaderboard && (c.qState === "closed" || c.status === "ended");
    const lb = showBoard || host ? this.leaderboard(att.pid) : { rows: [], myRank: null };

    const st: RoomState = {
      sessionId: c.sessionId, code: c.code, title: c.title, status: c.status, mode: c.mode, experienceMode: c.experienceMode, qIndex: c.qIndex, qState: c.qState,
      questionCount: c.questions.length, closesAt: c.closesAt, serverNow: Date.now(),
      question: q ? (host ? q : publicQuestion(q)) : null,
      outline: host ? c.questions.map((x) => ({ id: x.id, type: x.type, prompt: x.prompt })) : [],
      participantCount, online, answeredCount, answeredParticipants, resultsVisible: c.resultsVisible, settings: c.settings,
      summary: q && (host || (c.resultsVisible && c.qState === "closed" && q.type !== "qna")) ? summarize(q, rows) : null,
      leaderboard: c.experienceMode === "game" && g.enabled && g.leaderboard && (host || showBoard) ? lb.rows : null,
      survey: c.mode === "survey" && !host ? { questions: c.questions.map(publicQuestion), answered: this.surveyAnswered(att.pid) } : null,
      surveyCounts: c.mode === "survey" && host ? Object.fromEntries(c.questions.map((x) => [x.id, this.sql.exec("SELECT COUNT(DISTINCT dedupe_key) AS n FROM responses WHERE question_id = ?", x.id).one().n as number])) : null,
      qna: q?.type === "qna" && c.qState !== "idle" ? this.qnaItems(q.id, att.pid) : null,
      teamBoard: c.experienceMode === "game" && g.enabled && g.leaderboard && (host || showBoard) && c.settings.teams.length ? this.teamBoard(att.pid ? ((this.sql.exec("SELECT team FROM participants WHERE id = ?", att.pid).toArray()[0]?.team as string | null) ?? null) : null) : null,
    };
    if (!host && att.pid) {
      const p = this.sql.exec("SELECT name, points, streak FROM participants WHERE id = ?", att.pid).toArray()[0];
      let result: NonNullable<RoomState["me"]>["result"] = null;
      let answered = 0;
      if (q) {
        const mine = this.sql.exec("SELECT is_correct, points, dedupe_key FROM responses WHERE question_id = ? AND participant_id = ?", q.id, att.pid).toArray();
        answered = mine.length;
        if (q.anonymous) answered = (this.sql.exec("SELECT n FROM anon_answered WHERE question_id = ? AND participant_id = ?", q.id, att.pid).toArray()[0]?.n as number) ?? 0;
        if (mine.length && c.qState === "closed" && (c.experienceMode === "fgd" || g.feedback) && isScorable(q)) {
          const first = mine[0];
          result = { correct: first.is_correct === null ? null : first.is_correct === 1, points: c.experienceMode === "game" && g.enabled ? (first.points as number) : 0, explanation: q.explanation };
        }
      }
      st.me = { id: att.pid, name: (p?.name as string) ?? "Peserta", points: c.experienceMode === "game" && g.enabled ? ((p?.points as number) ?? 0) : 0, rank: c.experienceMode === "game" && g.enabled ? lb.myRank : null, streak: c.experienceMode === "game" && g.enabled && g.streaks ? ((p?.streak as number) ?? 0) : 0, answered, result };
    }
    return st;
  }

  private send(ws: WebSocket, m: ServerMsg) { try { ws.send(JSON.stringify(m)); } catch { /* socket gone */ } }

  private pushHosts() {
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Att | null;
      if (att?.role === "host") this.send(ws, { t: "state", state: this.stateFor(att) });
    }
  }
  private pushAll() {
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Att | null;
      if (att) this.send(ws, { t: "state", state: this.stateFor(att) });
    }
  }

  // ---- alarms: auto-close and flush to D1 ------------------------------------
  private async reschedule() {
    const c = this.core!;
    const times = [c.qState === "open" ? c.closesAt : null, c.nextFlushAt].filter((x): x is number => !!x);
    if (times.length) await this.ctx.storage.setAlarm(Math.min(...times));
  }

  async alarm() {
    const c = this.core;
    if (!c) return;
    const now = Date.now();
    if (c.qState === "open" && c.closesAt && now >= c.closesAt) {
      c.qState = "closed"; c.closesAt = null; this.save(); this.pushAll();
    }
    if (c.nextFlushAt && now >= c.nextFlushAt) await this.flush();
    await this.reschedule();
  }

  /** Copy unsynced responses to D1; safe to retry (INSERT OR IGNORE on unique keys). One bounded pass per invocation; leftovers continue on the next alarm. */
  private async flush() {
    const c = this.core!;
    try {
      const rows = this.sql.exec("SELECT * FROM responses WHERE synced = 0 ORDER BY submitted_at LIMIT ?", ROWS_PER_STMT * STMTS_PER_PASS).toArray();
      const stmts: D1PreparedStatement[] = [];
      for (let i = 0; i < rows.length; i += ROWS_PER_STMT) {
        const chunk = rows.slice(i, i + ROWS_PER_STMT);
        const binds = chunk.flatMap((r) => [r.id, c.sessionId, r.question_id, r.participant_id, r.dedupe_key, r.seq, r.answer_json, r.answer_text, r.is_correct, r.points, r.elapsed_ms, r.client_request_id, r.submitted_at, nowIso()]);
        stmts.push(this.env.DB.prepare(
          `INSERT OR IGNORE INTO responses (id, session_id, question_id, participant_id, dedupe_key, seq, answer_json, answer_text, is_correct, points, elapsed_ms, client_request_id, submitted_at, synced_at) VALUES ${chunk.map(() => "(?,?,?,?,?,?,?,?,?,?,?,?,?,?)").join(",")}`,
        ).bind(...binds));
      }
      if (stmts.length) {
        const res = await this.env.DB.batch(stmts);
        const written = res.reduce((n, r) => n + (r.meta.changes ?? 0), 0);
        // Rows already in D1 (an earlier pass that died before marking them) are expected after a crash; anything else is worth knowing.
        if (written < rows.length) console.warn(`flush: ${rows.length - written} of ${rows.length} rows were already present in D1`);
      }
      for (const r of rows) this.sql.exec("UPDATE responses SET synced = 1 WHERE id = ?", r.id);
      const left = this.sql.exec("SELECT COUNT(*) AS n FROM responses WHERE synced = 0").one().n as number;
      let votesLeft = 0;
      if (left === 0) { // votes go after the answers they refer to
        const vs = this.sql.exec("SELECT response_id, participant_id, voted_at FROM votes WHERE synced = 0 LIMIT 90").toArray();
        if (vs.length) {
          // D1 allows at most 100 bound parameters per statement: 4 per row, so 24 rows per statement.
          const stmts: D1PreparedStatement[] = [];
          for (let i = 0; i < vs.length; i += 24) {
            const ch = vs.slice(i, i + 24);
            stmts.push(this.env.DB.prepare(`INSERT OR IGNORE INTO response_votes (session_id, response_id, participant_id, voted_at) VALUES ${ch.map(() => "(?,?,?,?)").join(",")}`)
              .bind(...ch.flatMap((v) => [c.sessionId, v.response_id, v.participant_id, v.voted_at])));
          }
          await this.env.DB.batch(stmts);
          for (const v of vs) this.sql.exec("UPDATE votes SET synced = 1 WHERE response_id = ? AND participant_id = ?", v.response_id, v.participant_id);
        }
        votesLeft = this.sql.exec("SELECT COUNT(*) AS n FROM votes WHERE synced = 0").one().n as number;
      }
      c.nextFlushAt = left > 0 || votesLeft > 0 ? Date.now() + FLUSH_CONTINUE_MS : null;
    } catch (e) {
      console.error("flush failed:", e instanceof Error ? e.message : e);
      c.nextFlushAt = Date.now() + FLUSH_RETRY_MS;
    }
    this.save();
    await this.reschedule();
  }

  /** Test/ops helper: how many responses still wait to be copied to D1. */
  async pendingCount(): Promise<number> {
    return (this.sql.exec("SELECT COUNT(*) AS n FROM responses WHERE synced = 0").one().n as number) + (this.sql.exec("SELECT COUNT(*) AS n FROM votes WHERE synced = 0").one().n as number);
  }
}
