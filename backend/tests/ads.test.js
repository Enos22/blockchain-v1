import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import Database from 'better-sqlite3';
import { kenyanPhoneSchema } from '../schemas/game.schema.js';

const testDb = new Database(':memory:');
testDb.pragma('foreign_keys = ON');
testDb.exec(`
  CREATE TABLE users (phone TEXT PRIMARY KEY, name TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE ad_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT REFERENCES users(phone) ON DELETE CASCADE,
    type TEXT,
    reward TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
  INSERT INTO users (phone, name) VALUES ('254712345678', 'TestPlayer');
  INSERT INTO users (phone, name) VALUES ('254799999999', 'OtherPlayer');
`);

const app = express();
app.use(express.json());

const mockAuth = (req, res, next) => {
  const phone = req.headers['x-test-user'];
  if (!phone) return res.status(401).json({ error: 'Unauthorized' });
  req.user = { phone };
  next();
};

const insertAdEventStmt = testDb.prepare(
  `INSERT INTO ad_events (phone, type, reward) VALUES (?, ?, ?)`
);

const countRewardedStmt = testDb.prepare(
  `SELECT COUNT(*) AS c FROM ad_events WHERE phone = ? AND type = 'rewarded_watch'`
);

app.post('/ads/rewarded', mockAuth, (req, res) => {
  insertAdEventStmt.run(req.user.phone, 'rewarded_watch', '+100 points');
  res.json({ ok: true, reward: '+100 points' });
});

app.post('/ads/impression', mockAuth, (req, res) => {
  const type = typeof req.body?.type === 'string' && req.body.type.trim()
    ? req.body.type.trim()
    : 'banner_view';

  insertAdEventStmt.run(req.user.phone, type, 'none');
  res.json({ ok: true });
});

app.get('/ads/stats/:phone', mockAuth, (req, res) => {
  const parsed = kenyanPhoneSchema.safeParse(req.params.phone);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid phone number' });
  }

  const normalizedPhone = parsed.data;
  if (req.user.phone !== normalizedPhone) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const total = countRewardedStmt.get(normalizedPhone);
  res.json({ rewardedWatched: total.c });
});

describe('Ads API', () => {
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

  it('starts with 0 rewarded ads watched', async () => {
    const res = await fetch(`${baseUrl}/ads/stats/0712345678`, {
      headers: { 'x-test-user': '254712345678' },
    });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { rewardedWatched: 0 });
  });

  it('records rewarded ad views and increments stats (ignoring banner impressions)', async () => {
    const r1 = await fetch(`${baseUrl}/ads/rewarded`, {
      method: 'POST',
      headers: { 'x-test-user': '254712345678' },
    });
    assert.equal(r1.status, 200);
    assert.deepEqual(await r1.json(), { ok: true, reward: '+100 points' });

    await fetch(`${baseUrl}/ads/rewarded`, {
      method: 'POST',
      headers: { 'x-test-user': '254712345678' },
    });

    const imp = await fetch(`${baseUrl}/ads/impression`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-test-user': '254712345678',
      },
      body: JSON.stringify({ type: 'interstitial_view' }),
    });
    assert.equal(imp.status, 200);

    const statsRes = await fetch(`${baseUrl}/ads/stats/+254712345678`, {
      headers: { 'x-test-user': '254712345678' },
    });
    assert.equal(statsRes.status, 200);
    assert.deepEqual(await statsRes.json(), { rewardedWatched: 2 });
  });

  it('defaults impression type to banner_view when body is empty', async () => {
    const res = await fetch(`${baseUrl}/ads/impression`, {
      method: 'POST',
      headers: { 'x-test-user': '254712345678' },
    });
    assert.equal(res.status, 200);

    const row = testDb
      .prepare(`SELECT type, reward FROM ad_events WHERE phone = '254712345678' ORDER BY id DESC LIMIT 1`)
      .get();
    assert.deepEqual(row, { type: 'banner_view', reward: 'none' });
  });

  it('blocks viewing another player stats (403 Forbidden)', async () => {
    const res = await fetch(`${baseUrl}/ads/stats/0799999999`, {
      headers: { 'x-test-user': '254712345678' },
    });
    assert.equal(res.status, 403);
  });

  it('rejects invalid phone formats with 400', async () => {
    const res = await fetch(`${baseUrl}/ads/stats/not-a-phone`, {
      headers: { 'x-test-user': '254712345678' },
    });
    assert.equal(res.status, 400);
  });
});
