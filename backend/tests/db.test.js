
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { initDb } from '../db.js';

describe('Blockfall Database Schema', () => {
  let db;

  beforeEach(() => {
    // Creates a fresh, isolated database in RAM before every test
    db = initDb(':memory:');
  });

  afterEach(() => {
    db.close();
  });

  it('should create all 6 expected tables', () => {
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all()
      .map((row) => row.name);

    assert.deepEqual(tables.sort(), [
      'ad_events',
      'play_history',
      'player_saves',
      'refresh_tokens',
      'sessions',
      'users',
    ]);
  });

  it('should insert and retrieve a user and their game save', () => {
    db.prepare('INSERT INTO users (phone, name) VALUES (?, ?)').run('+254700000000', 'PlayerOne');
    
    db.prepare(`
      INSERT INTO player_saves (phone, score, level, lines, board, stage, mode)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('+254700000000', 1500, 3, 25, '[[0,1],[1,1]]', 'stage-1', 'classic');

    const save = db.prepare('SELECT * FROM player_saves WHERE phone = ?').get('+254700000000');
    
    assert.equal(save.score, 1500);
    assert.equal(save.level, 3);
  });

  it('should reject sessions for non-existent users (foreign key check)', () => {
    assert.throws(() => {
      db.prepare('INSERT INTO sessions (id, phone, expires_at) VALUES (?, ?, ?)').run(
        'sess_123',
        '+254799999999',
        '2026-12-01 00:00:00'
      );
    }, /FOREIGN KEY constraint failed/);
  });
});
