/**
 * ID CARD QR KEY
 * The QR on a student ID card opens /verify-id/<studentId>?k=<key>. The key is
 * an HMAC of the student ID, so only someone holding the card can look it up:
 * guessing other student IDs shows nothing. Key: ID_CARD_KEY from .env,
 * otherwise derived from the JWT secret.
 */
import crypto from 'crypto';
import { getJwtSecret } from '../utils/jwtHelper.js';

const secret = () => `cg-idcard:${process.env.ID_CARD_KEY || getJwtSecret()}`;

export const idCardKey = (studentId) => crypto.createHmac('sha256', secret())
  .update(String(studentId || '').toUpperCase().trim())
  .digest('base64url')
  .slice(0, 16);

export const checkIdCardKey = (studentId, key) => {
  const want = Buffer.from(idCardKey(studentId));
  const got = Buffer.from(String(key || ''));
  return Boolean(studentId) && want.length === got.length && crypto.timingSafeEqual(want, got);
};
