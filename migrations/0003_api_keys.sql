-- Read-only API keys. Only a SHA-256 of the secret is stored; the full key is shown once at creation.
CREATE TABLE api_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  last_used_at TEXT,
  revoked_at TEXT);
CREATE INDEX idx_keys_user ON api_keys(user_id);
