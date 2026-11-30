import db from '../db.js';
import { verifyAccess } from '../utils/jwt.js';

export function requireAuth(req, res, next) {
  if (!process.env.JWT_SECRET) {
    console.error('CRITICAL: JWT_SECRET is not defined');
    return res.status(500).json({ error: 'Internal server error' });
  }

  const authHeader = req.headers.authorization;
  const match = authHeader?.match(/^Bearer\s+(\S+)$/i);
  const token = match ? match[1] : null;

  if (!token) {
    return res.status(401).json({ error: 'Missing token' });
  }

  let payload;
  try {
    payload = verifyAccess(token);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired' });
    }
    return res.status(401).json({ error: 'Invalid token' });
  }

  if (!payload?.sessionId || !payload?.phone) {
    return res.status(401).json({ error: 'Invalid token payload' });
  }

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
