// middleware/routes/auth.js
import express from 'express';
import db from '../db.js';
import { validate } from '../middleware/validate.js';
import { loginSchema, refreshSchema } from '../schemas/auth.schema.js';
import { makeSession, makeAccess, makeRefresh, hashToken } from '../utils/jwt.js';

const r = express.Router();

function parseSqliteUtc(dateStr) {
  if (!dateStr) return new Date(0);
  // Normalize "YYYY-MM-DD HH:MM:SS" to ISO-8601 UTC "YYYY-MM-DDTHH:MM:SSZ"
  const iso = dateStr.includes('T') ? dateStr : dateStr.replace(' ', 'T');
  return new Date(iso.endsWith('Z') ? iso : `${iso}Z`);
}

const createLoginSession = db.transaction((phone, name, device, ip) => {
  db.prepare(`INSERT OR IGNORE INTO users (phone, name) VALUES (?, ?)`).run(phone, name);
  db.prepare(`UPDATE users SET name = ? WHERE phone = ?`).run(name, phone);

  const sessionId = makeSession();
  const access = makeAccess(phone, name, sessionId);
  const refresh = makeRefresh();
  const refreshHash = hashToken(refresh);

  db.prepare(`
    INSERT INTO sessions (id, phone, device, ip, expires_at, revoked) 
    VALUES (?, ?, ?, ?, datetime('now', '+7 days'), 0)
  `).run(sessionId, phone, device, ip);

  db.prepare(`
    INSERT INTO refresh_tokens (token, phone, session_id, expires_at, revoked) 
    VALUES (?, ?, ?, datetime('now', '+7 days'), 0)
  `).run(refreshHash, phone, sessionId);

  return { access, refresh };
});

const rotateRefreshToken = db.transaction((oldTokenHash, phone, name, sessionId) => {
  const newAccess = makeAccess(phone, name, sessionId);
  const newRefresh = makeRefresh();
  const newRefreshHash = hashToken(newRefresh);

  db.prepare(`UPDATE refresh_tokens SET revoked = 1 WHERE token = ?`).run(oldTokenHash);

  db.prepare(`
    INSERT INTO refresh_tokens (token, phone, session_id, expires_at, revoked) 
    VALUES (?, ?, ?, datetime('now', '+7 days'), 0)
  `).run(newRefreshHash, phone, sessionId);

  db.prepare(`
    UPDATE sessions SET expires_at = datetime('now', '+7 days') WHERE id = ?
  `).run(sessionId);

  return { access: newAccess, refresh: newRefresh };
});

const revokeSession = db.transaction((sessionId) => {
  db.prepare(`UPDATE refresh_tokens SET revoked = 1 WHERE session_id = ?`).run(sessionId);
  db.prepare(`UPDATE sessions SET revoked = 1 WHERE id = ?`).run(sessionId);
});

r.post('/login', validate(loginSchema), (req, res) => {
  const { phone, name } = req.body;
  const device = req.headers['user-agent'] || 'web';

  const { access, refresh } = createLoginSession(phone, name, device, req.ip);

  res.json({ ok: true, access, refresh, player: { phone, name } });
});

r.post('/refresh', validate(refreshSchema), (req, res) => {
  const incomingHash = hashToken(req.body.refresh);

  const row = db.prepare(`
    SELECT rt.*, u.name, s.expires_at AS session_expires, s.revoked AS session_revoked
    FROM refresh_tokens rt
    JOIN users u ON rt.phone = u.phone
    JOIN sessions s ON rt.session_id = s.id
    WHERE rt.token = ?
  `).get(incomingHash);

  if (!row) {
    return res.status(401).json({ error: 'Invalid refresh token' });
  }

  // Reuse detection: if token or session was already revoked, kill the entire session
  if (row.revoked === 1 || row.session_revoked === 1) {
    revokeSession(row.session_id);
    return res.status(401).json({ error: 'Token reuse detected. Session terminated.' });
  }

  const now = new Date();
  if (parseSqliteUtc(row.expires_at) <= now || parseSqliteUtc(row.session_expires) <= now) {
    return res.status(401).json({ error: 'Session expired' });
  }

  const { access, refresh } = rotateRefreshToken(incomingHash, row.phone, row.name, row.session_id);

  res.json({ ok: true, access, refresh });
});

r.post('/logout', (req, res) => {
  const { refresh } = req.body;

  if (refresh) {
    const incomingHash = hashToken(refresh);
    const tokenRow = db.prepare(`SELECT session_id FROM refresh_tokens WHERE token = ?`).get(incomingHash);

    if (tokenRow) {
      revokeSession(tokenRow.session_id);
    }
  }

  res.json({ ok: true });
});

export default r;
