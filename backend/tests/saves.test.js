import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import Database from 'better-sqlite3';
import { validate } from '../middleware/validate.js';
import { saveSchema, kenyanPhoneSchema } from '../schemas/game.schema.js';

// 1. Setup an isolated in-memory database
const testDb = new Database(':memory:');
testDb.pragma('foreign_keys = ON');
testDb.exec(`
  CREATE TABLE users (phone TEXT PRIMARY KEY, name TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE player_saves (
    phone TEXT PRIMARY KEY REFERENCES users(phone) ON DELETE CASCADE,
    score INTEGER, level INTEGER, lines INTEGER, board TEXT,
    time_left INTEGER, stage TEXT, mode TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
  INSERT INTO users (phone, name) VALUES ('254712345678', 'TestPlayer');
  INSERT INTO users (phone, name) VALUES ('254799999999', 'OtherPlayer');
`);

// 2. Build a minimal Express app mirroring your middleware & routes/saves.js
const app = express();
app.use(express.json());

const mockAuth = (req, res, next) => {
  const phone = req.headers['x-test-user'];
  if (!phone) return res.status(401).json({ error: 'Unauthorized' });
  req.user = { phone };
  next();
};

const upsertSaveStmt = testDb.prepare(`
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

const getSaveStmt = testDb.prepare(`SELECT * FROM player_saves WHERE phone = ?`);

app.post('/saves', mockAuth, validate(saveSchema), (req, res) => {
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

app.get('/saves/:phone', mockAuth, (req, res) => {
  const parsed = kenyanPhoneSchema.safeParse(req.params.phone);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid phone number' });
  }

  if (req.user.phone !== parsed.data) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const save = getSaveStmt.get(parsed.data);
  res.json({ save: save ? { ...save, board: JSON.parse(save.board || '[]') } : null });
});

const emptyBoard = () => Array.from({ length: 20 }, () => Array(10).fill(0));

describe('Saves API', () => {
  let server;
  let baseUrl;

  before(() => {
    server = app.listen(0);
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(() => {
    server.close();
    testDb.close();
  });

  it('returns null when no save exists yet', async () => {
    const res = await fetch(`${baseUrl}/saves/0712345678`, {
      headers: { 'x-test-user': '254712345678' },
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.save, null);
  });

  it('creates and retrieves a valid save (normalizing 07... to 254...)', async () => {
    const payload = {
      playerId: '0712345678',
      score: 600,
      level: 1,
      lines: 2,
      board: emptyBoard(),
      timeLeft: 120,
      stage: 'easy',
      mode: 'timed',
    };

    const postRes = await fetch(`${baseUrl}/saves`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-test-user': '254712345678',
      },
      body: JSON.stringify(payload),
    });
    assert.equal(postRes.status, 200);
    assert.deepEqual(await postRes.json(), { ok: true });

    const getRes = await fetch(`${baseUrl}/saves/+254712345678`, {
      headers: { 'x-test-user': '254712345678' },
    });
    const { save } = await getRes.json();
    assert.equal(getRes.status, 200);
    assert.equal(save.score, 600);
    assert.equal(save.time_left, 120);
    assert.equal(save.board.length, 20);
  });

  it('rejects saving to another player ID (403 Forbidden)', async () => {
    const res = await fetch(`${baseUrl}/saves`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-test-user': '254712345678',
      },
      body: JSON.stringify({
        playerId: '0799999999',
        score: 300,
        level: 1,
        lines: 1,
        board: emptyBoard(),
        timeLeft: 100,
        stage: 'easy',
        mode: 'classic',
      }),
    });
    assert.equal(res.status, 403);
  });

  it('rejects cheated/impossible scores via Zod superRefine (400)', async () => {
    const res = await fetch(`${baseUrl}/saves`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-test-user': '254712345678',
      },
      body: JSON.stringify({
        playerId: '0712345678',
        score: 99999,
        level: 1,
        lines: 1,
        board: emptyBoard(),
        timeLeft: 100,
        stage: 'easy',
        mode: 'classic',
      }),
    });
    assert.equal(res.status, 400);
  });
});
