import jwt from "jsonwebtoken";
import db from '../db.js'; 

export function requireAuth(req, res, next) {

  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

  if (!token) {
    return res.status(401).json({ 
        error: 'Missing token' });
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ 
        error: 'Invalid token' });
  }

  const session = db
    .prepare(`SELECT * FROM sessions WHERE id = ? AND revoked = 0 AND expires_at > datetime('now')`)
    .get(payload.sessionId);

  if (!session) {
    return res.status(401).json({ 
        error: 'Session expired' });
  }

  req.user = payload;
  next();
}
