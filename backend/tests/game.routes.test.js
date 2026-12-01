import { describe, it, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';

process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = 'test-secret-key-12345';

const { default: db } = await import('../db.js');
const { makeAccess, makeSession } = await import(
  '../utils/jwt.js'
);
const { default: gameRouter } = await import(
  '../middleware/routes/game.js'
);

const app = express();
app.use(express.json());
app.use('/game', gameRouter);

function seedUser({
  phone,
  name,
  revoked = 0,
  offset = '+1 hour',
}) {
  const sid = makeSession();
  db.prepare(
    'INSERT INTO users (phone, name) VALUES (?, ?)'
  ).run(phone, name);
  db.prepare(
    `INSERT INTO sessions
     (id, phone, device, ip, expires_at, revoked)
     VALUES (?, ?, 'test', '127.0.0.1',
             datetime('now', ?), ?)`
  ).run(sid, phone, offset, revoked);

  return { sid, token: makeAccess(phone, name, sid) };
}

const makeBoard = (v = 0) =>
  Array.from({ length: 20 }, () => Array(10).fill(v));

describe('Game Routes', () => {
  const u1 = { phone: '254700000001', name: 'PlayerOne' };
  const u2 = { phone: '254700000002', name: 'PlayerTwo' };
  let token;
  let sid;

  beforeEach(() => {
    db.exec(`
      DELETE FROM player_saves;
      DELETE FROM play_history;
      DELETE FROM sessions;
      DELETE FROM users;
    `);
    const seeded = seedUser(u1);
    token = seeded.token;
    sid = seeded.sid;
    seedUser(u2);
  });

  after(() => db.close());

  describe('POST /game/finish', () => {
    const validFinish = {
      phone: '0700000001',
      name: 'PlayerOne',
      stage: 'medium',
      score: 9000,
      level: 4,
      lines: 32,
    };

    it('saves game & normalizes phone', async () => {
      const res = await request(app)
        .post('/game/finish')
        .set('Authorization', `Bearer ${token}`)
        .send(validFinish);

      assert.equal(res.status, 200);
      assert.equal(res.body.ok, true);

      const row = db
        .prepare('SELECT * FROM play_history WHERE id = ?')
        .get(res.body.id);
      assert.equal(row.phone, '254700000001');
      assert.equal(row.score, 9000);
    });

    it('clears active save on finish', async () => {
      db.prepare(
        `INSERT INTO player_saves
         (phone, score, level, lines, board,
          time_left, stage, mode)
         VALUES (?, 4500, 2, 15, ?, 90,
                 'medium', 'timed')`
      ).run(u1.phone, JSON.stringify(makeBoard(1)));

      const res = await request(app)
        .post('/game/finish')
        .set('Authorization', `Bearer ${token}`)
        .send(validFinish);

      assert.equal(res.status, 200);
      const save = db
        .prepare('SELECT * FROM player_saves WHERE phone = ?')
        .get(u1.phone);
      assert.equal(save, undefined);
    });

    it('rejects missing token (401)', async () => {
      const res = await request(app)
        .post('/game/finish')
        .send(validFinish);
      assert.equal(res.status, 401);
    });

    it('rejects revoked session (401)', async () => {
      db.prepare(
        'UPDATE sessions SET revoked = 1 WHERE id = ?'
      ).run(sid);

      const res = await request(app)
        .post('/game/finish')
        .set('Authorization', `Bearer ${token}`)
        .send(validFinish);
      assert.equal(res.status, 401);
    });

    it('rejects expired session (401)', async () => {
      db.prepare(
        `UPDATE sessions
         SET expires_at = datetime('now', '-5 minutes')
         WHERE id = ?`
      ).run(sid);

      const res = await request(app)
        .post('/game/finish')
        .set('Authorization', `Bearer ${token}`)
        .send(validFinish);
      assert.equal(res.status, 401);
    });

    it('blocks other player phone (403)', async () => {
      const res = await request(app)
        .post('/game/finish')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...validFinish, phone: u2.phone });
      assert.equal(res.status, 403);
    });

    it('rejects impossible score (400)', async () => {
      const res = await request(app)
        .post('/game/finish')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...validFinish, lines: 10, score: 3001 });
      assert.equal(res.status, 400);
    });

    it('rejects invalid level (400)', async () => {
      const res = await request(app)
        .post('/game/finish')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ...validFinish,
          lines: 10,
          score: 1000,
          level: 3,
        });
      assert.equal(res.status, 400);
    });
  });

  describe('GET /game/history/:phone', () => {
    it('returns history newest first', async () => {
      const ins = db.prepare(
        `INSERT INTO play_history
         (phone, player_name, stage, score,
          level_reached, lines, played_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      ins.run(
        u1.phone, 'PlayerOne', 'easy',
        500, 1, 5, '2026-01-01 10:00:00'
      );
      ins.run(
        u1.phone, 'PlayerOne', 'hard',
        2000, 3, 18, '2026-01-01 12:00:00'
      );

      const res = await request(app)
        .get(`/game/history/${u1.phone}`)
        .set('Authorization', `Bearer ${token}`);

      assert.equal(res.status, 200);
      assert.equal(res.body.length, 2);
      assert.equal(res.body.at(0).score, 2000);
      assert.equal(res.body.at(1).score, 500);
    });

    it('blocks other player history (403)', async () => {
      const res = await request(app)
        .get(`/game/history/${u2.phone}`)
        .set('Authorization', `Bearer ${token}`);
      assert.equal(res.status, 403);
    });
  });

  describe('POST & GET /game/save', () => {
    const validSave = {
      playerId: u1.phone,
      score: 2400,
      level: 2,
      lines: 12,
      board: makeBoard(0),
      timeLeft: 120,
      stage: 'hard',
      mode: 'timed',
    };

    it('saves and upserts game state', async () => {
      const r1 = await request(app)
        .post('/game/save')
        .set('Authorization', `Bearer ${token}`)
        .send(validSave);
      assert.equal(r1.status, 200);

      const nextBoard = makeBoard(3);
      const r2 = await request(app)
        .post('/game/save')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ...validSave,
          score: 4800,
          level: 3,
          lines: 20,
          board: nextBoard,
          timeLeft: 65,
        });
      assert.equal(r2.status, 200);

      const rows = db
        .prepare('SELECT * FROM player_saves WHERE phone = ?')
        .all(u1.phone);
      assert.equal(rows.length, 1);
      assert.equal(rows.at(0).score, 4800);
      assert.deepEqual(
        JSON.parse(rows.at(0).board),
        nextBoard
      );
    });

    it('loads and parses saved board', async () => {
      const board = makeBoard(2);
      board.at(19)[4] = 7;

      await request(app)
        .post('/game/save')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...validSave, board });

      const res = await request(app)
        .get('/game/save')
        .set('Authorization', `Bearer ${token}`);

      assert.equal(res.status, 200);
      assert.equal(res.body.score, 2400);
      assert.equal(res.body.board.at(19).at(4), 7);
    });

    it('returns 404 when no save exists', async () => {
      const res = await request(app)
        .get('/game/save')
        .set('Authorization', `Bearer ${token}`);
      assert.equal(res.status, 404);
    });

    it('blocks saving for other user (403)', async () => {
      const res = await request(app)
        .post('/game/save')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...validSave, playerId: u2.phone });
      assert.equal(res.status, 403);
    });

    it('rejects bad board size (400)', async () => {
      const bad = Array.from(
        { length: 19 },
        () => Array(10).fill(0)
      );
      const res = await request(app)
        .post('/game/save')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...validSave, board: bad });
      assert.equal(res.status, 400);
    });

    it('rejects score > 0 at 180s timed (400)', async () => {
      const res = await request(app)
        .post('/game/save')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ...validSave,
          mode: 'timed',
          timeLeft: 180,
          score: 300,
        });
      assert.equal(res.status, 400);
    });
  });
});
