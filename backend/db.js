// db.js
import Database from 'better-sqlite3';

export function initDb(dbPath = 'blockfall-v1.db') {
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (phone TEXT PRIMARY KEY, name TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, phone TEXT REFERENCES users(phone) ON DELETE CASCADE, device TEXT, ip TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, expires_at DATETIME, revoked INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS refresh_tokens (token TEXT PRIMARY KEY, phone TEXT REFERENCES users(phone) ON DELETE CASCADE, session_id TEXT REFERENCES sessions(id) ON DELETE CASCADE, expires_at DATETIME, revoked INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS play_history (id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT REFERENCES users(phone) ON DELETE CASCADE, player_name TEXT, stage TEXT, score INTEGER, level_reached INTEGER, lines INTEGER, played_at DATETIME DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS player_saves (phone TEXT PRIMARY KEY REFERENCES users(phone) ON DELETE CASCADE, score INTEGER, level INTEGER, lines INTEGER, board TEXT, time_left INTEGER, stage TEXT, mode TEXT, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS ad_events (id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT REFERENCES users(phone) ON DELETE CASCADE, type TEXT, reward TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);

    CREATE INDEX IF NOT EXISTS idx_sessions_phone ON sessions(phone);
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_session ON refresh_tokens(session_id);
    CREATE INDEX IF NOT EXISTS idx_play_history_phone ON play_history(phone);
  `);

  return db;
}


const db = initDb(process.env.DB_PATH || 'blockfall-v1.db');
export default db;


