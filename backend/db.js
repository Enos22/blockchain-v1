import Database from 'better-sqlite3';

const db = new Database('blockfall-v1.db');


db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    phone TEXT PRIMARY KEY,
    name TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    phone TEXT NOT NULL REFERENCES users(phone) ON DELETE CASCADE,
    device TEXT,
    ip TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL,
    revoked INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS refresh_tokens (
    token TEXT PRIMARY KEY,
    phone TEXT NOT NULL REFERENCES users(phone) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    expires_at DATETIME NOT NULL,
    revoked INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS play_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL REFERENCES users(phone) ON DELETE CASCADE,
    player_name TEXT,
    stage TEXT,
    score INTEGER DEFAULT 0,
    level_reached INTEGER DEFAULT 1,
    lines INTEGER DEFAULT 0,
    played_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS player_saves (
    phone TEXT PRIMARY KEY REFERENCES users(phone) ON DELETE CASCADE,
    score INTEGER DEFAULT 0,
    level INTEGER DEFAULT 1,
    lines INTEGER DEFAULT 0,
    board TEXT,
    time_left INTEGER,
    stage TEXT,
    mode TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS ad_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL REFERENCES users(phone) ON DELETE CASCADE,
    type TEXT,
    reward TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  -- Indexes for common query patterns
  CREATE INDEX IF NOT EXISTS idx_sessions_phone ON sessions(phone);
  CREATE INDEX IF NOT EXISTS idx_refresh_session ON refresh_tokens(session_id);
  CREATE INDEX IF NOT EXISTS idx_history_phone ON play_history(phone);
  CREATE INDEX IF NOT EXISTS idx_history_leaderboard ON play_history(stage, score DESC);
`);

export default db;
