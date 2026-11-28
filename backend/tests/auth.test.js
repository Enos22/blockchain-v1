// import { describe, it, beforeEach, afterEach } from 'node:test';
// import assert from 'node:assert/strict';
// import jwt from 'jsonwebtoken';
// import db from '../db.js';
// import { requireAuth } from '../middleware/auth.js';

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { makeSession, makeAccess, makeFresh, hashToken } from '../utils/jwt.js';

describe('Auth Token Generators', () => {
  const originalSecret = process.env.JWT_SECRET;
  const originalExpires = process.env.JWT_EXPIRES;

  before(() => {
    process.env.JWT_SECRET = 'test-super-secret-key-123';
    delete process.env.JWT_EXPIRES;

  after(() => {
    process.env.JWT_SECRET = originalSecret;
    process.env.JWT_EXPIRES = originalExpires;
  });

  it('makeSession() generates a valid UUID v4', () => {
    const sessionId = makeSession();
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    
    assert.match(sessionId, uuidRegex);
  });

  it('makeAccess() signs a valid JWT with expected payload and 15m expiry', () => {
    const token = makeAccess('+254700000000', 'Jane Doe', 'session-123');
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    assert.equal(decoded.phone, '+254700000000');
    assert.equal(decoded.name, 'Jane Doe');
    assert.equal(decoded.sessionId, 'session-123');
    
    assert.equal(decoded.exp - decoded.iat, 900);
  });

  it('makeAccess() throws an error if JWT_SECRET is missing', () => {
    delete process.env.JWT_SECRET;

    assert.throws(
      () => makeAccess('+254700000000', 'Jane Doe', 'session-123'),
      /JWT_SECRET environment variable is missing/
    );

    // Restore secret for any subsequent tests
    process.env.JWT_SECRET = 'test-super-secret-key-123';
  });

  it('makeFresh() generates a 96-character hex string', () => {
    const refreshToken = makeFresh();
    
    // 48 bytes in hex = 96 characters
    assert.equal(refreshToken.length, 96);
    assert.match(refreshToken, /^[0-9a-f]+$/i);
  });
});
});