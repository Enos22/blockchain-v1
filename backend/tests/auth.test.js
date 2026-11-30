// tests/auth.test.js
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import express from 'express';

process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = 'test-super-secret-key-123';

const { default: db } = await import('../db.js');
const { default: authRouter } = await import('../middleware/routes/auth.js');
const { requireAuth } = await import('../middleware/auth.js');

const app = express();
app.use(express.json());
app.use('/auth', authRouter);
app.get('/protected', requireAuth, (req, res) => {
  res.json({ ok: true, user: req.user });
});

describe('Auth Routes & Session Security', () => {
  beforeEach(() => {
    db.exec(`
      DELETE FROM refresh_tokens;
      DELETE FROM sessions;
      DELETE FROM users;
    `);
  });

  it('POST /auth/login creates user, session, and returns tokens', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ phone: '+254700000001', name: 'PlayerOne' });

    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.ok(res.body.access);
    assert.ok(res.body.refresh);
    // Schema normalizes +254700000001 -> 254700000001
    assert.deepEqual(res.body.player, { phone: '254700000001', name: 'PlayerOne' });

    const tokenRow = db.prepare(`SELECT token FROM refresh_tokens`).get();
    assert.notEqual(tokenRow.token, res.body.refresh);
  });

  it('POST /auth/login updates user name on subsequent login', async () => {
    await request(app).post('/auth/login').send({ phone: '+254700000001', name: 'OldName' });
    const res = await request(app).post('/auth/login').send({ phone: '+254700000001', name: 'NewName' });

    assert.equal(res.status, 200);
    const user = db.prepare(`SELECT name FROM users WHERE phone = ?`).get('254700000001');
    assert.equal(user.name, 'NewName');
  });

  it('GET /protected allows valid access token and blocks missing/bad tokens', async () => {
    const login = await request(app)
      .post('/auth/login')
      .send({ phone: '+254700000001', name: 'PlayerOne' });

    const okRes = await request(app)
      .get('/protected')
      .set('Authorization', `Bearer ${login.body.access}`);

    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.user.phone, '254700000001');

    const failRes = await request(app).get('/protected');
    assert.equal(failRes.status, 401);
  });

  it('POST /auth/refresh rotates tokens and preserves user name', async () => {
    const login = await request(app)
      .post('/auth/login')
      .send({ phone: '+254700000001', name: 'PlayerOne' });

    const refreshRes = await request(app)
      .post('/auth/refresh')
      .send({ refresh: login.body.refresh });

    assert.equal(refreshRes.status, 200);
    assert.ok(refreshRes.body.access);
    assert.ok(refreshRes.body.refresh);
    assert.notEqual(refreshRes.body.refresh, login.body.refresh);

    const me = await request(app)
      .get('/protected')
      .set('Authorization', `Bearer ${refreshRes.body.access}`);

    assert.equal(me.body.user.name, 'PlayerOne');
  });

  it('POST /auth/refresh kills entire session if an old refresh token is reused', async () => {
    const login = await request(app)
      .post('/auth/login')
      .send({ phone: '+254700000001', name: 'PlayerOne' });

    const firstRefresh = login.body.refresh;

    const rotateRes = await request(app)
      .post('/auth/refresh')
      .send({ refresh: firstRefresh });
    assert.equal(rotateRes.status, 200);

    const replayRes = await request(app)
      .post('/auth/refresh')
      .send({ refresh: firstRefresh });

    assert.equal(replayRes.status, 401);
    assert.match(replayRes.body.error, /reuse detected/i);

    const blockedRes = await request(app)
      .get('/protected')
      .set('Authorization', `Bearer ${rotateRes.body.access}`);

    assert.equal(blockedRes.status, 401);
  });

  it('POST /auth/logout immediately revokes session and blocks protected routes', async () => {
    const login = await request(app)
      .post('/auth/login')
      .send({ phone: '+254700000001', name: 'PlayerOne' });

    const logoutRes = await request(app)
      .post('/auth/logout')
      .send({ refresh: login.body.refresh });

    assert.equal(logoutRes.status, 200);

    const protectedRes = await request(app)
      .get('/protected')
      .set('Authorization', `Bearer ${login.body.access}`);

    assert.equal(protectedRes.status, 401);

    const refreshRes = await request(app)
      .post('/auth/refresh')
      .send({ refresh: login.body.refresh });

    assert.equal(refreshRes.status, 401);
  });
});
