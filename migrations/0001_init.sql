-- Ids: prefixed ULIDs. Times: UTC ISO-8601 text.
CREATE TABLE users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','facilitator')),
  disabled_at TEXT, created_at TEXT NOT NULL);

CREATE TABLE auth_sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL);

CREATE TABLE activities (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL, description TEXT, category TEXT,
  facilitator_name TEXT, target_group TEXT,
  planned_at TEXT, duration_min INTEGER,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('public','private')),
  registration TEXT NOT NULL DEFAULT 'none' CHECK (registration IN ('none','optional','required')),
  identity_mode TEXT NOT NULL DEFAULT 'nickname' CHECK (identity_mode IN ('anonymous','nickname','named')),
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, archived_at TEXT);

CREATE TABLE rounds (
  id TEXT PRIMARY KEY, activity_id TEXT NOT NULL REFERENCES activities(id),
  kind TEXT NOT NULL CHECK (kind IN ('standalone','pre','post','followup')),
  title TEXT NOT NULL, position INTEGER NOT NULL);

CREATE TABLE questions (
  id TEXT PRIMARY KEY, round_id TEXT NOT NULL REFERENCES rounds(id),
  position INTEGER NOT NULL, type TEXT NOT NULL,
  prompt TEXT NOT NULL, config_json TEXT NOT NULL DEFAULT '{}',
  correct_json TEXT, points INTEGER NOT NULL DEFAULT 0,
  time_limit_s INTEGER, required INTEGER NOT NULL DEFAULT 1,
  shuffle INTEGER NOT NULL DEFAULT 0, anonymous INTEGER NOT NULL DEFAULT 0,
  max_responses INTEGER NOT NULL DEFAULT 1,
  explanation TEXT, media_url TEXT,
  source_question_id TEXT REFERENCES questions(id));

CREATE TABLE sessions (
  id TEXT PRIMARY KEY, activity_id TEXT NOT NULL REFERENCES activities(id),
  round_id TEXT NOT NULL REFERENCES rounds(id),
  join_code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','lobby','live','ended')),
  results_visible INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL REFERENCES users(id),
  started_at TEXT, ended_at TEXT);

CREATE TABLE participants (
  id TEXT PRIMARY KEY, activity_id TEXT NOT NULL REFERENCES activities(id),
  nickname TEXT, full_name TEXT, device_hash TEXT, participant_code TEXT,
  created_at TEXT NOT NULL);

CREATE TABLE teams (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id), name TEXT NOT NULL);

CREATE TABLE session_participants (
  session_id TEXT NOT NULL REFERENCES sessions(id),
  participant_id TEXT NOT NULL REFERENCES participants(id),
  team_id TEXT REFERENCES teams(id),
  joined_at TEXT NOT NULL, last_seen_at TEXT,
  PRIMARY KEY (session_id, participant_id));

CREATE TABLE demographic_fields (
  id TEXT PRIMARY KEY, activity_id TEXT NOT NULL REFERENCES activities(id),
  key TEXT NOT NULL, label TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('select','text','number')),
  options_json TEXT, required INTEGER NOT NULL DEFAULT 0, position INTEGER NOT NULL);

CREATE TABLE participant_attributes (
  participant_id TEXT NOT NULL REFERENCES participants(id),
  field_id TEXT NOT NULL REFERENCES demographic_fields(id),
  value TEXT, PRIMARY KEY (participant_id, field_id));

CREATE TABLE responses (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id),
  question_id TEXT NOT NULL REFERENCES questions(id),
  participant_id TEXT REFERENCES participants(id),
  dedupe_key TEXT NOT NULL,
  seq INTEGER NOT NULL DEFAULT 1,
  answer_json TEXT NOT NULL, answer_text TEXT,
  is_correct INTEGER, points INTEGER NOT NULL DEFAULT 0, elapsed_ms INTEGER,
  client_request_id TEXT NOT NULL,
  submitted_at TEXT NOT NULL, synced_at TEXT,
  UNIQUE (session_id, client_request_id),   -- scoped to the session: an id reused elsewhere must never swallow a real answer
  UNIQUE (session_id, question_id, dedupe_key, seq));

CREATE TABLE code_book (
  id TEXT PRIMARY KEY, activity_id TEXT NOT NULL REFERENCES activities(id), label TEXT NOT NULL);
CREATE TABLE response_codes (
  response_id TEXT NOT NULL REFERENCES responses(id),
  code_id TEXT NOT NULL REFERENCES code_book(id),
  coded_by TEXT NOT NULL REFERENCES users(id), coded_at TEXT NOT NULL,
  PRIMARY KEY (response_id, code_id));

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY, user_id TEXT, action TEXT NOT NULL,
  entity TEXT, entity_id TEXT, at TEXT NOT NULL);

CREATE INDEX idx_resp_q ON responses(session_id, question_id);
CREATE INDEX idx_resp_p ON responses(participant_id);
CREATE INDEX idx_q_round ON questions(round_id, position);
CREATE INDEX idx_act_owner ON activities(owner_id);
