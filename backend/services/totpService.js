/**
 * TWO-FACTOR LOGIN CODES (totpService.js)
 * Time-based one-time codes (RFC 6238: 6 digits, 30 s, SHA-1), the kind made by
 * Google Authenticator, Microsoft Authenticator, Authy etc.
 * Backup codes are 10-character one-time codes, stored as SHA-256 hashes.
 */
import crypto from 'crypto';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP = 30;

export const base32Encode = (buf) => {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
};

export const base32Decode = (str) => {
  const clean = String(str || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
};

export const newSecret = () => base32Encode(crypto.randomBytes(20));

export const codeAt = (secret, step) => {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1e6).padStart(6, '0');
};

export const currentStep = (now = Date.now()) => Math.floor(now / 1000 / STEP);

/**
 * Check a 6-digit code, allowing one step of clock drift either way.
 * Returns the matched step (so the caller can refuse re-use) or -1.
 */
export const verifyCode = (secret, code, { now = Date.now(), lastStep = -1 } = {}) => {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c) || !secret) return -1;
  const s = currentStep(now);
  for (const step of [s, s - 1, s + 1]) {
    if (step <= lastStep) continue;
    const want = codeAt(secret, step);
    if (crypto.timingSafeEqual(Buffer.from(want), Buffer.from(c))) return step;
  }
  return -1;
};

export const otpauthUrl = ({ secret, account, issuer = 'Code Guru Admin' }) =>
  `otpauth://totp/${encodeURIComponent(`${issuer}:${account}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${STEP}`;

// ---- backup codes
const hashCode = (c) => crypto.createHash('sha256').update(String(c).toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex');

export const newBackupCodes = (n = 8) => {
  const plain = Array.from({ length: n }, () => {
    const raw = base32Encode(crypto.randomBytes(7)).slice(0, 10);
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
  return { plain, hashes: plain.map(hashCode) };
};

/** Returns the hash list without the used code, or null if the code is not valid */
export const useBackupCode = (hashes, code) => {
  const h = hashCode(code);
  const list = Array.isArray(hashes) ? hashes : [];
  return list.includes(h) ? list.filter((x) => x !== h) : null;
};
