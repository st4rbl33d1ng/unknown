PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS ascii_gallery_posts (
  id TEXT PRIMARY KEY NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  subtitle TEXT,
  body_html TEXT NOT NULL DEFAULT '',
  data_blocks_html TEXT NOT NULL DEFAULT '',
  scoped_css TEXT NOT NULL DEFAULT '',
  script_content TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_ascii_gallery_slug ON ascii_gallery_posts(slug);
CREATE INDEX IF NOT EXISTS idx_ascii_gallery_created ON ascii_gallery_posts(created_at DESC);
