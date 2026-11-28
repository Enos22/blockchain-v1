import { describe, it, mock, beforeEach } from 'node:test';
import assert from 'node:assert';
import { cacheFor } from '../middleware/cache.js'; // Keep your working path here

describe('cacheFor middleware', () => {
  let req, res, jsonMock, next;

  beforeEach(() => {
    jsonMock = mock.fn((data) => data);
    req = {
      method: 'GET',
      originalUrl: `/api/data-${Math.random()}`
    };
    res = {
      statusCode: 200,
      json: jsonMock
    };
    next = mock.fn();
  });

  it('calls next() and caches the JSON response on a cache miss', () => {
    const middleware = cacheFor(10);
    middleware(req, res, next);

    assert.strictEqual(next.mock.callCount(), 1);

    const payload = { ok: true };
    res.json(payload);

    assert.strictEqual(jsonMock.mock.callCount(), 1);
    assert.deepStrictEqual(jsonMock.mock.calls[0].arguments[0], payload);
  });

  it('returns cached data and skips next() on a cache hit within TTL', () => {
    const middleware = cacheFor(10);
    const payload = { items: [1, 2, 3] };

    // 1. First request (miss)
    middleware(req, res, next);
    res.json(payload);

    // 2. Second request (hit)
    const next2 = mock.fn();
    middleware(req, res, next2);

    assert.strictEqual(next2.mock.callCount(), 0);
    assert.strictEqual(jsonMock.mock.callCount(), 2);
    assert.deepStrictEqual(jsonMock.mock.calls[1].arguments[0], payload);
  });

  it('expires the cache after the specified seconds', () => {
    mock.timers.enable({ apis: ['Date'] });
    const middleware = cacheFor(5);

    // 1. Initial request at t = 0
    middleware(req, res, next);
    res.json({ version: 1 });

    // 2. Advance time past the 5s TTL
    mock.timers.tick(5001);

    // 3. Request after expiration (should miss and call next)
    const nextAfterExpiry = mock.fn();
    middleware(req, res, nextAfterExpiry);

    assert.strictEqual(nextAfterExpiry.mock.callCount(), 1);
    mock.timers.reset();
  });
});
