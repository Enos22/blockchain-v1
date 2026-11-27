import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';

const scoreSchema = z.object({
  stage: z.string().min(1),
  score: z.number().int().nonnegative(),
  lines: z.number().int().nonnegative(),
});

function runMiddleware(schema, body) {
  return new Promise((resolve) => {
    const req = { body };

    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(responseBody) {
        resolve({ status: this.statusCode, body: responseBody, nextCalled: false, parsedBody: req.body });
      },
    };

    const next = () => {
      resolve({ status: 200, body: null, nextCalled: true, parsedBody: req.body });
    };

    validate(schema)(req, res, next);
  });
}

describe('validate Middleware', () => {
  it('should allow valid request bodies and call next()', async () => {
    const payload = { stage: 'stage-1', score: 2500, lines: 18 };
    const result = await runMiddleware(scoreSchema, payload);

    assert.equal(result.nextCalled, true);
    assert.deepEqual(result.parsedBody, payload);
  });

  it('should strip unknown/extra fields from req.body', async () => {
    const payload = { stage: 'stage-1', score: 2500, lines: 18, isAdmin: true };
    const result = await runMiddleware(scoreSchema, payload);

    assert.equal(result.nextCalled, true);
    assert.equal(result.parsedBody.isAdmin, undefined);
    assert.deepEqual(result.parsedBody, { stage: 'stage-1', score: 2500, lines: 18 });
  });

  it('should return 400 and validation details when fields are invalid', async () => {
    const badPayload = { stage: '', score: -50, lines: 'not-a-number' };
    const result = await runMiddleware(scoreSchema, badPayload);

    assert.equal(result.nextCalled, false);
    assert.equal(result.status, 400);
    assert.equal(result.body.error, 'Validation failed');
    assert.ok(Array.isArray(result.body.details));
    assert.equal(result.body.details.length, 3);
  });

  it('should return 400 when req.body is missing or undefined', async () => {
    const result = await runMiddleware(scoreSchema, undefined);

    assert.equal(result.nextCalled, false);
    assert.equal(result.status, 400);
    assert.equal(result.body.error, 'Validation failed');
  });
});
