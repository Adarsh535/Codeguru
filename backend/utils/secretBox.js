/**
 * Reversible encryption (AES-256-GCM) for the staff login password copy that only
 * the owner (Master Admin) may read. The real login check still uses the bcrypt hash.
 * Key: STAFF_PASSWORD_KEY from .env, otherwise derived from the JWT secret.
 */
import crypto from 'crypto';
import { getJwtSecret } from './jwtHelper.js';

const key = () => crypto.createHash('sha256')
  .update(`cg-staff-password:${process.env.STAFF_PASSWORD_KEY || getJwtSecret()}`)
  .digest();

export const sealSecret = (plain) => {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join('.');
};

export const openSecret = (sealed) => {
  try {
    const [v, iv, tag, data] = String(sealed || '').split('.');
    if (v !== 'v1') return '';
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
};
