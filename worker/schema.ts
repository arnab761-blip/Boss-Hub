// Idempotent D1 schema bootstrap so fresh accounts/databases work immediately.
// Safe to run repeatedly; guarded per isolate so it runs only once per cold start.

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS workspace_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    workspace_name TEXT NOT NULL DEFAULT 'Boss Hub',
    allow_public_signup INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `INSERT OR IGNORE INTO workspace_settings (id, workspace_name, allow_public_signup) VALUES (1, 'Boss Hub', 0)`,
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    google_sub TEXT UNIQUE,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    avatar_url TEXT,
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS allowed_emails (
    email TEXT PRIMARY KEY,
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
    display_name TEXT,
    added_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `INSERT OR IGNORE INTO allowed_emails (email, role, display_name, added_by) VALUES ('arnab.rts761@gmail.com', 'admin', 'Arnab', 'system')`,
  `INSERT OR IGNORE INTO allowed_emails (email, role, display_name, added_by) VALUES ('arnabarnab761@gmail.com', 'admin', 'Arnab', 'system')`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_agent TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS oauth_states (
    state TEXT PRIMARY KEY,
    code_verifier TEXT NOT NULL,
    redirect_to TEXT NOT NULL DEFAULT '/',
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS channels (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'channel' CHECK (kind IN ('channel', 'dm')),
    color TEXT NOT NULL DEFAULT '#0084ff',
    is_archived INTEGER NOT NULL DEFAULT 0,
    created_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL DEFAULT '',
    reply_to_id TEXT,
    source_tag TEXT NOT NULL DEFAULT 'boss_hub' CHECK (source_tag IN ('boss_hub', 'messenger', 'telegram', 'whatsapp')),
    is_pinned INTEGER NOT NULL DEFAULT 0,
    edited_at TEXT,
    deleted_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_messages_channel_created ON messages(channel_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_messages_pinned ON messages(channel_id, is_pinned)`,
  `CREATE TABLE IF NOT EXISTS reactions (
    message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    emoji TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (message_id, user_id, emoji)
  )`,
  `CREATE TABLE IF NOT EXISTS files (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_files_channel ON files(channel_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_files_name ON files(filename)`,
  `CREATE TABLE IF NOT EXISTS file_blobs (
    storage_key TEXT NOT NULL,
    chunk_index INTEGER NOT NULL,
    data_base64 TEXT NOT NULL,
    PRIMARY KEY (storage_key, chunk_index)
  )`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done')),
    assignee_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    due_date TEXT,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tasks_channel ON tasks(channel_id, status)`,
  `CREATE TABLE IF NOT EXISTS read_receipts (
    channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    last_read_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (channel_id, user_id)
  )`,
  `INSERT OR IGNORE INTO channels (id, slug, name, description, kind, color, created_by) VALUES ('ch_general', 'general', 'General & Bossing', 'Main workspace chat for quick syncs, updates, and daily priorities.', 'dm', '#0084FF', 'system')`,
  `INSERT OR IGNORE INTO channels (id, slug, name, description, kind, color, created_by) VALUES ('ch_files', 'pdf-vault', 'PDF & File Drops', 'Drop important PDFs, contracts, specs, and receipts here so nothing gets lost.', 'channel', '#8B5CF6', 'system')`,
  `INSERT OR IGNORE INTO channels (id, slug, name, description, kind, color, created_by) VALUES ('ch_messenger', 'captured-notes', 'Captured from Apps', 'Save key messages forwarded or copied from Messenger, Telegram & WhatsApp.', 'channel', '#10B981', 'system')`,
];

let schemaReadyPromise: Promise<void> | null = null;

async function migrateFilesTableForTelegram(db: D1Database): Promise<void> {
  const row = await db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'files'")
    .first<{ sql: string | null }>();

  if (!row?.sql) {
    return;
  }

  // Note: source_tag CHECK already contains 'telegram', so check the storage_backend CHECK specifically!
  const alreadyMigrated =
    /storage_backend\s+TEXT\s+NOT\s+NULL\s+CHECK\s*\(\s*storage_backend\s+IN\s*\([^)]*'telegram'/i.test(
      row.sql
    );
  if (alreadyMigrated) {
    return;
  }

  // Safely rebuild files table to allow storage_backend = 'telegram' while preserving all existing rows.
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS files_new (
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
    )`),
    db.prepare(`INSERT OR IGNORE INTO files_new (id, channel_id, message_id, user_id, filename, mime_type, size_bytes, storage_backend, storage_key, source_tag, created_at)
      SELECT id, channel_id, message_id, user_id, filename, mime_type, size_bytes, storage_backend, storage_key, source_tag, created_at FROM files`),
    db.prepare(`DROP TABLE files`),
    db.prepare(`ALTER TABLE files_new RENAME TO files`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_files_channel ON files(channel_id, created_at DESC)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_files_name ON files(filename)`),
  ]);
}

export function ensureSchema(db: D1Database): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const stmts = SCHEMA_STATEMENTS.map((sql) => db.prepare(sql));
      await db.batch(stmts);
      await migrateFilesTableForTelegram(db);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}
