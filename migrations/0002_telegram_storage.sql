-- Allow 'telegram' as a storage_backend in files table
CREATE TABLE files_new (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  message_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  storage_backend TEXT NOT NULL CHECK (storage_backend IN ('r2', 'telegram', 'd1')),
  storage_key TEXT NOT NULL UNIQUE,
  source_tag TEXT NOT NULL DEFAULT 'boss_hub' CHECK (source_tag IN ('boss_hub', 'messenger', 'telegram', 'whatsapp')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO files_new (id, channel_id, message_id, user_id, filename, mime_type, size_bytes, storage_backend, storage_key, source_tag, created_at)
SELECT id, channel_id, message_id, user_id, filename, mime_type, size_bytes, storage_backend, storage_key, source_tag, created_at FROM files;

DROP TABLE files;
ALTER TABLE files_new RENAME TO files;

CREATE INDEX IF NOT EXISTS idx_files_channel ON files(channel_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_files_name ON files(filename);
