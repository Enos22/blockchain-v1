import express from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { saveSchema, kenyanPhoneSchema } from '../schemas/game.schema.js';

const r = express.Router();

const upsertSaveStmt = db.prepare(`
  INSERT INTO player_saves (phone, score, level, lines, board, time_left, stage, mode)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(phone) DO UPDATE SET
    score = excluded.score,
    level = excluded.level,
    lines = excluded.lines,
    board = excluded.board,
    time_left = excluded.time_left,
    stage = excluded.stage,
    mode = excluded.mode,
    updated_at = CURRENT_TIMESTAMP
`);

const getSaveStmt = db.prepare(`SELECT * FROM player_saves WHERE phone = ?`);

r.post('/', requireAuth, validate(saveSchema), (req, res) => {
  const { playerId, score, level, lines, board, timeLeft, stage, mode } = req.body;

  const parsedPhone = kenyanPhoneSchema.safeParse(playerId);
  const normalizedPhone = parsedPhone.success ? parsedPhone.data : playerId;

  if (req.user.phone !== normalizedPhone) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  upsertSaveStmt.run(
    normalizedPhone,
    score,
    level,
    lines,
    JSON.stringify(board),
    timeLeft,
    stage,
    mode
  );

  res.json({ ok: true });
});

r.get('/:phone', requireAuth, (req, res) => {
  const parsed = kenyanPhoneSchema.safeParse(req.params.phone);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid phone number' });
  }

  const normalizedPhone = parsed.data;
  if (req.user.phone !== normalizedPhone) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const save = getSaveStmt.get(normalizedPhone);

  res.json({
    save: save ? { ...save, board: JSON.parse(save.board || '[]') } : null,
  });
});

export default r;
