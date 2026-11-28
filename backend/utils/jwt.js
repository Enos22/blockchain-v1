import jwt from 'jsonwebtoken';
import crypto from 'crypto';

export function makeSession(){
    return crypto.randomUUID();
}

export function makeAccess(phone, name, sessionId) {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET environment variable is missing');
  }

  return jwt.sign(
    { phone, name, sessionId },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES || '15m' }
  );
}


export function makeFresh(){
    return crypto.randomBytes(48).toString('hex');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

