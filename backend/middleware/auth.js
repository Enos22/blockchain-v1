import jwt from 'jsonwebtoken';
import db from '../db.js';

export function requireAuth(req, res, next) {
  if (!process.env.JWT_SECRET) {
    console.error('CRITICAL: JWT_SECRET is not defined');
    return res.status(500).json({ error: 'Internal server error' });
  }

  // 1. Handle case-insensitive "Bearer" and extra whitespace safely
  const authHeader = req.headers.authorization;
  const match = authHeader?.match(/^Bearer\s+(\S+)$/i);
  const token = match ? match[1] : null;

  if (!token) {
    return res.status(401).json({ error: 'Missing token' });
  }

  // 2. Verify token and distinguish expiration from tampering
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired' });
    }
    return res.status(401).json({ error: 'Invalid token' });
  }

  // 3. Guard against malformed payloads missing sessionId
  if (!payload?.sessionId) {
    return res.status(401).json({ error: 'Invalid token payload' });
  }

  // 4. Verify active session in SQLite
  // NOTE: Ensure `expires_at` in your DB uses 'YYYY-MM-DD HH:MM:SS' format to match datetime('now')
  const session = db
    .prepare(
      `SELECT id FROM sessions 
       WHERE id = ? AND revoked = 0 AND expires_at > datetime('now')`
    )
    .get(payload.sessionId);

  if (!session) {
    return res.status(401).json({ error: 'Session expired or revoked' });
  }

  req.user = payload;
  next();
}
