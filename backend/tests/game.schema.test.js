import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { finishSchema, saveSchema } from '../schemas/game.schema.js';

describe('finishSchema validation', () => {
  const validFinishPayload = {
    phone: '0712345678',
    name: 'Player_One',
    stage: 'hard',
    score: 2500,
    level: 2,
    lines: 12,
  };

  it('passes with valid player data', () => {
    const result = finishSchema.safeParse(validFinishPayload);
    assert.equal(result.success, true);
  });

  it('passes with +254 international phone format', () => {
    const result = finishSchema.safeParse({
      ...validFinishPayload,
      phone: '+254712345678',
    });
    assert.equal(result.success, true);
  });

  it('rejects invalid phone numbers', () => {
    const result = finishSchema.safeParse({
      ...validFinishPayload,
      phone: '12345',
    });
    assert.equal(result.success, false);
    assert.equal(
      result.error.issues[0].message,
      'Enter a valid phone number (e.g., 0712345678 or +254712345678).'
    );
  });

  it('rejects impossibly high score for lines cleared (anti-cheat)', () => {
    const result = finishSchema.safeParse({
      ...validFinishPayload,
      lines: 2,
      score: 5000, 
    });
    assert.equal(result.success, false);
    assert.equal(
      result.error.issues[0].message,
      'Score is impossibly high for the number of lines cleared.'
    );
  });

  it('rejects level that does not match lines cleared (anti-cheat)', () => {
    const result = finishSchema.safeParse({
      ...validFinishPayload,
      score: 1000, 
      lines: 5,
      level: 4, 
    });
    assert.equal(result.success, false);
    assert.equal(
      result.error.issues[0].message,
      'Level does not match line progression.'
    );
  });
});

describe('saveSchema validation', () => {
  const createBoard = (rows = 20, cols = 10) =>
    Array.from({ length: rows }, () => Array(cols).fill(0));

  const validSavePayload = {
    playerId: 'player-123',
    score: 1200,
    level: 1,
    lines: 5,
    board: createBoard(20, 10),
    timeLeft: 145,
    stage: 'medium',
    mode: 'timed',
  };

  it('passes with a valid game state save', () => {
    const result = saveSchema.safeParse(validSavePayload);
    assert.equal(result.success, true);
  });

  it('rejects incorrect board dimensions', () => {
    const result = saveSchema.safeParse({
      ...validSavePayload,
      board: createBoard(15, 10),
    });
    assert.equal(result.success, false);
    assert.equal(
      result.error.issues[0].message,
      'Board must have exactly 20 rows.'
    );
  });

  it('rejects score > 0 if timer has not started in timed mode (anti-cheat)', () => {
    const result = saveSchema.safeParse({
      ...validSavePayload,
      mode: 'timed',
      timeLeft: 180,
      score: 300,
      lines: 1,
    });
    assert.equal(result.success, false);
    assert.equal(
      result.error.issues[0].message,
      'Cannot have a score before the timer starts.'
    );
  });
});
