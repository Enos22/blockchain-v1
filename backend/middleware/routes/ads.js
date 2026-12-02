import express from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { kenyanPhoneSchema } from '../schemas/game.schema.js';

const r = express.Router();

const insertAdEventStmt = db.prepare(
  `INSERT INTO ad_events (phone, type, reward) VALUES (?, ?, ?)`
);

const countRewardedStmt = db.prepare(
  `SELECT COUNT(*) AS c FROM ad_events WHERE phone = ? AND type = 'rewarded_watch'`
);

r.post('/rewarded', requireAuth, (req, res) => {
  insertAdEventStmt.run(req.user.phone, 'rewarded_watch', '+100 points');
  res.json({
    ok: true,
    reward: '+100 points',
  });
});

r.post('/impression', requireAuth, (req, res) => {
  const type = typeof req.body?.type === 'string' && req.body.type.trim()
    ? req.body.type.trim()
    : 'banner_view';

  insertAdEventStmt.run(req.user.phone, type, 'none');
  res.json({
    ok: true,
  });
});

r.get('/stats/:phone', requireAuth, (req, res) => {
  const parsed = kenyanPhoneSchema.safeParse(req.params.phone);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid phone number' });
  }

  const normalizedPhone = parsed.data;
  if (req.user.phone !== normalizedPhone) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const total = countRewardedStmt.get(normalizedPhone);
  res.json({
    rewardedWatched: total.c,
  });
});

export default r;
