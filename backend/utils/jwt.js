import jwt from 'jsonwebtoken';
import crypto from 'crypto';

function getSecret() {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET environment variable is missing');
  }
  return process.env.JWT_SECRET;
}

export function makeSession() {
  return crypto.randomUUID();
}

export function makeAccess(phone, name, sessionId) {
  return jwt.sign(
    { phone, name, sessionId },
    getSecret(),
    { expiresIn: process.env.JWT_EXPIRES || '15m' }
  );
}

export function verifyAccess(token) {
  return jwt.verify(token, getSecret());
}

export function makeRefresh() {
  return crypto.randomBytes(48).toString('hex');
}

export const makeFresh = makeRefresh;

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}
