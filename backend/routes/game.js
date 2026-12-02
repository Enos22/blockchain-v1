import express from 'express';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { finishSchema, saveSchema } from '../schemas/game.schema.js';


const r = express.Router();

const insertHistoryStmt = db.prepare(`
  INSERT INTO play_history (phone, player_name, stage, score, level_reached, lines)
  VALUES (?, ?, ?, ?, ?, ?)
`);

const getHistoryStmt = db.prepare(`
  SELECT id, phone, player_name, stage, score, level_reached, lines, played_at
  FROM play_history
  WHERE phone = ?
  ORDER BY played_at DESC
  LIMIT 20
`);

const upsertSaveStmt = db.prepare(`
  INSERT INTO player_saves (phone, score, level, lines, board, time_left, stage, mode, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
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

const getSaveStmt = db.prepare(`
  SELECT phone, score, level, lines, board, time_left, stage, mode, updated_at
  FROM player_saves
  WHERE phone = ?
`);

const deleteSaveStmt = db.prepare(`
  DELETE FROM player_saves
  WHERE phone = ?
`);

const recordFinishedGame = db.transaction((phone, name, stage, score, level, lines) => {
  const info = insertHistoryStmt.run(phone, name, stage, score, level, lines);
  deleteSaveStmt.run(phone);
  return info.lastInsertRowid;
});

r.post('/finish', requireAuth, validate(finishSchema), (req, res) => {
  try {
    const { phone, name, stage, score, level, lines } = req.body;

    if (phone !== req.user.phone) {
      return res.status(403).json({ error: 'Cannot submit scores for another player' });
    }

    const id = recordFinishedGame(req.user.phone, name, stage, score, level, lines);
    res.json({ ok: true, id });
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
      return res.status(400).json({ error: 'User profile not found' });
    }
    console.error('Error saving play history:', err);
    res.status(500).json({ error: 'Failed to save game history' });
  }
});

r.get('/history/:phone', requireAuth, (req, res) => {
  if (req.user.phone !== req.params.phone) {
    return res.status(403).json({ error: 'Cannot view other players' });
  }

  try {
    const rows = getHistoryStmt.all(req.params.phone);
    res.json(rows);
  } catch (err) {
    console.error('Error fetching play history:', err);
    res.status(500).json({ error: 'Failed to retrieve history' });
  }
});

r.post('/save', requireAuth, validate(saveSchema), (req, res) => {
  try {
    const { playerId, score, level, lines, board, timeLeft, stage, mode } = req.body;

    if (playerId !== req.user.phone) {
      return res.status(403).json({ error: 'Cannot save game for another player' });
    }

    upsertSaveStmt.run(
      req.user.phone,
      score,
      level,
      lines,
      JSON.stringify(board), 
      timeLeft,
      stage,
      mode
    );

    res.json({ ok: true });
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
      return res.status(400).json({ error: 'User profile not found' });
    }
    console.error('Error saving game state:', err);
    res.status(500).json({ error: 'Failed to save game state' });
  }
});

r.get('/save', requireAuth, (req, res) => {
  try {
    const row = getSaveStmt.get(req.user.phone);
    if (!row) {
      return res.status(404).json({ error: 'No saved game found' });
    }

    res.json({
      ...row,
      board: JSON.parse(row.board),
    });
  } catch (err) {
    console.error('Error loading saved game:', err);
    res.status(500).json({ error: 'Failed to load saved game' });
  }
});

export default r;
