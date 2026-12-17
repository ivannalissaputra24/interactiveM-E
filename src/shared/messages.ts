import type { Answer, Question, Summary } from "./questions";

export interface GamificationSettings {
  enabled: boolean;     // points, ranks, streaks, animations master switch
  leaderboard: boolean;
  timeBonus: boolean;
  streaks: boolean;
  feedback: boolean;    // tell participants if an answer was right after the question closes
}
export const DEFAULT_GAMIFICATION: GamificationSettings = {
  enabled: true, leaderboard: true, timeBonus: true, streaks: true, feedback: true,
};

export interface ActivitySettings { gamification: GamificationSettings; teams: string[] }
export const parseSettings = (json: string | null | undefined): ActivitySettings => {
  let raw: any = {};
  try { raw = json ? JSON.parse(json) : {}; } catch { /* keep defaults */ }
  return { gamification: { ...DEFAULT_GAMIFICATION, ...(raw.gamification ?? {}) }, teams: Array.isArray(raw.teams) ? raw.teams.filter((t: unknown) => typeof t === "string") : [] };
};

export type HostCmd =
  | { t: "host.start" }
  | { t: "host.goto"; index: number }
  | { t: "host.open" }
  | { t: "host.close" }
  | { t: "host.reveal"; visible: boolean }
  | { t: "host.end" };

export type ClientMsg =
  | HostCmd
  | { t: "answer"; questionId: string; answer: Answer; requestId: string }
  | { t: "vote"; responseId: string }
  | { t: "ping" };

export interface QnaItem { id: string; text: string; votes: number; voted: boolean }
export interface LeaderRow { rank: number; name: string; points: number; me?: boolean }
/** Team score is the average points per member, so larger teams get no advantage. */
export interface TeamRow { rank: number; name: string; avg: number; total: number; members: number; mine?: boolean }

export interface RoomState {
  sessionId: string;
  code: string;
  title: string;
  status: "lobby" | "live" | "ended";
  mode: "live" | "survey";           // survey: participants answer every question at their own pace
  experienceMode: "fgd" | "game";    // FGD is facilitator-led; game uses automatic progression and scoring
  qIndex: number;                    // -1 before start
  qState: "idle" | "open" | "closed";
  questionCount: number;
  closesAt: number | null;           // epoch ms
  serverNow: number;
  question: Question | null;         // host gets the key; participants get it stripped
  outline: { id: string; type: string; prompt: string }[]; // host only
  participantCount: number;
  online: number;
  answeredParticipants: { name: string; answered: number }[]; // host-only participant progress list
  answeredCount: number;             // distinct participants who answered current question
  resultsVisible: boolean;
  settings: ActivitySettings;
  summary: Summary | null;           // host always; participants only when resultsVisible
  leaderboard: LeaderRow[] | null;
  teamBoard: TeamRow[] | null;
  survey: { questions: Question[]; answered: Record<string, number> } | null; // participants in survey mode
  surveyCounts: Record<string, number> | null;   // host in survey mode: respondents per question
  qna: QnaItem[] | null;             // Q&A questions with vote counts (current question only)
  me?: {
    id: string; name: string; points: number; rank: number | null; streak: number;
    answered: number;                // responses given to the current question
    result: { correct: boolean | null; points: number; explanation: string | null } | null;
  };
}

export type ServerMsg =
  | { t: "state"; state: RoomState }
  | { t: "ack"; requestId: string; ok: boolean; duplicate?: boolean; error?: string }
  | { t: "ended" };
