CREATE TABLE IF NOT EXISTS comment_rate_limits (
  bucket_hash TEXT PRIMARY KEY NOT NULL,
  window_started_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL CHECK (attempts >= 1)
);
