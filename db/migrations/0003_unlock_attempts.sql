CREATE UNIQUE INDEX IF NOT EXISTS idx_post_one_key ON post_keys(post_id);

CREATE TABLE IF NOT EXISTS unlock_attempts (
  bucket_hash TEXT PRIMARY KEY NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 5),
  window_started_at INTEGER NOT NULL,
  blocked_until INTEGER
);

CREATE INDEX IF NOT EXISTS idx_unlock_attempts_blocked_until ON unlock_attempts(blocked_until);
