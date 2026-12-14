-- Custom M&E indicators: a named measure over one question (or participation), with a target.
CREATE TABLE indicators (
  id TEXT PRIMARY KEY,
  activity_id TEXT NOT NULL REFERENCES activities(id),
  name TEXT NOT NULL,
  question_id TEXT REFERENCES questions(id),   -- NULL for participation indicators
  metric TEXT NOT NULL CHECK (metric IN ('correct_rate','mean','top_box','option_share','response_rate')),
  param REAL,                                   -- top_box: minimum value counted; option_share: option index
  target REAL NOT NULL,                         -- a share between 0 and 1, or a scale value for 'mean'
  direction TEXT NOT NULL DEFAULT 'gte' CHECK (direction IN ('gte','lte')),
  created_at TEXT NOT NULL);
CREATE INDEX idx_ind_act ON indicators(activity_id);
