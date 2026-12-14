-- Votes on Q&A questions. One vote per participant per submitted question; never edited, only added.
CREATE TABLE response_votes (
  session_id TEXT NOT NULL REFERENCES sessions(id),
  response_id TEXT NOT NULL,
  participant_id TEXT NOT NULL,
  voted_at TEXT NOT NULL,
  PRIMARY KEY (response_id, participant_id));
CREATE INDEX idx_votes_session ON response_votes(session_id);
