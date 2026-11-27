import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import db from '../db.js';
import { requireAuth } from '../middleware/auth.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key';

function runMiddleware(authHeader) {
  return new Promise((resolve) => {
    const req = {
      headers: authHeader ? { authorization: authHeader } : {},
    };

    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        resolve({ status: this.statusCode, body, nextCalled: false, user: req.user });
      },
    };

    const next = () => {
      resolve({ status: 200, body: null, nextCalled: true, user: req.user });
    };

    requireAuth(req, res, next);
  });
}

describe('requireAuth Middleware', () => {
  const testPhone = '+254720406241';
  const testSessionId = 'enos_2026';

  beforeEach(() => {
    // Insert test user and an active session valid for 1 hour
    db.prepare('INSERT OR IGNORE INTO users (phone, name) VALUES (?, ?)').run(testPhone, 'TestPlayer');
    db.prepare(`
      INSERT OR REPLACE INTO sessions (id, phone, expires_at, revoked)
      VALUES (?, ?, datetime('now', '+1 hour'), 0)
    `).run(testSessionId, testPhone);
  });

  afterEach(() => {
    // Clean up test data after each test
    db.prepare('DELETE FROM sessions WHERE id = ?').run(testSessionId);
    db.prepare('DELETE FROM users WHERE phone = ?').run(testPhone);
  });

  it('should block requests with no Authorization header', async () => {
    const result = await runMiddleware(null);

    assert.equal(result.nextCalled, false);
    assert.equal(result.status, 401);
    assert.equal(result.body.error, 'Missing token');
  });

  it('should block requests with an invalid or tampered JWT', async () => {
    const fakeToken = jwt.sign({ phone: testPhone, sessionId: testSessionId }, 'wrong-secret');
    const result = await runMiddleware(`Bearer ${fakeToken}`);

    assert.equal(result.nextCalled, false);
    assert.equal(result.status, 401);
    assert.equal(result.body.error, 'Invalid token');
  });

  it('should block requests when the session is revoked in the database', async () => {
    db.prepare('UPDATE sessions SET revoked = 1 WHERE id = ?').run(testSessionId);

    const token = jwt.sign({ phone: testPhone, sessionId: testSessionId }, process.env.JWT_SECRET);
    const result = await runMiddleware(`Bearer ${token}`);

    assert.equal(result.nextCalled, false);
    assert.equal(result.status, 401);
    assert.equal(result.body.error, 'Session expired');
  });

  it('should block requests when the session is expired in the database', async () => {
    db.prepare("UPDATE sessions SET expires_at = datetime('now', '-1 minute') WHERE id = ?").run(testSessionId);

    const token = jwt.sign({ phone: testPhone, sessionId: testSessionId }, process.env.JWT_SECRET);
    const result = await runMiddleware(`Bearer ${token}`);

    assert.equal(result.nextCalled, false);
    assert.equal(result.status, 401);
    assert.equal(result.body.error, 'Session expired');
  });

  it('should allow valid requests and attach payload to req.user', async () => {
    const token = jwt.sign({ phone: testPhone, sessionId: testSessionId }, process.env.JWT_SECRET);
    const result = await runMiddleware(`Bearer ${token}`);

    assert.equal(result.nextCalled, true);
    assert.equal(result.user.phone, testPhone);
    assert.equal(result.user.sessionId, testSessionId);
  });
});
