/**
 * ============================================================================
 * CONTROLLER: DATABASE BACKUP (backupController.js)
 * ============================================================================
 * GET /api/admin/backup/summary → collection names + document counts (owner only)
 * GET /api/admin/backup/download → one JSON file with every collection (owner only)
 *
 * Streamed collection by collection, so a large database does not sit in memory.
 * Never included: password hashes and encrypted passwords, OTP codes, 2FA secrets,
 * and the binary data of selfies / ID photos (their records are kept without the image).
 * Every download is written to the audit log.
 */

import mongoose from 'mongoose';
import { fail } from '../../services/opsHelpers.js';
import { recordAuditLog } from '../../services/auditService.js';

// collections left out completely
const SKIP = new Set(['otps', 'otpcodes', 'sessions', 'activesessions', 'system.views']);
// fields removed per collection
const STRIP = {
  admins: ['password', 'loginPasswordEnc', 'twoFactorSecret', 'twoFactorPending', 'twoFactorBackupCodes', 'failedLoginAttempts', 'lockUntil'],
  students: ['otp', 'otpHash'],
  attendanceselfies: ['data'],
  studentphotos: ['data']
};

const ownerOnly = (req, res) => {
  if (!req.access?.isOwner) { fail(res, 403, 'Only the Master Admin can take a database backup'); return false; }
  return true;
};

const listCollections = async () => {
  const cols = await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray();
  return cols.map((c) => c.name).filter((n) => !SKIP.has(n) && !n.startsWith('system.')).sort();
};

export const getBackupSummary = async (req, res) => {
  try {
    if (!ownerOnly(req, res)) return;
    const names = await listCollections();
    const db = mongoose.connection.db;
    const counts = await Promise.all(names.map((n) => db.collection(n).estimatedDocumentCount()));
    const stats = await db.stats().catch(() => null);
    return res.json({
      success: true,
      data: {
        database: db.databaseName,
        collections: names.map((n, i) => ({ name: n, count: counts[i], stripped: STRIP[n] || [] })),
        totalDocuments: counts.reduce((s, c) => s + c, 0),
        dataSizeMb: stats ? Math.round((stats.dataSize / 1048576) * 10) / 10 : null,
        skipped: [...SKIP].filter((n) => n !== 'system.views')
      }
    });
  } catch (error) {
    console.error('[getBackupSummary Error]:', error.message);
    return fail(res, 500, 'Could not read the database');
  }
};

export const downloadBackup = async (req, res) => {
  if (!ownerOnly(req, res)) return;
  let started = false;
  try {
    const db = mongoose.connection.db;
    const names = await listCollections();
    const stamp = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 16).replace(/[:T]/g, '-');

    await recordAuditLog({
      action: 'DATABASE_BACKUP',
      admin: req.admin,
      targetType: 'Database',
      targetId: null,
      details: { collections: names.length },
      req
    }).catch(() => {});

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="codeguru-backup-${stamp}.json"`);
    res.setHeader('Cache-Control', 'no-store');
    started = true;

    const write = (s) => (res.write(s) ? Promise.resolve() : new Promise((r) => res.once('drain', r)));
    await write(`{"backup":${JSON.stringify({ app: 'CodeGuru portal', database: db.databaseName, takenAt: new Date().toISOString(), takenBy: req.admin?.email || '', note: 'Passwords, OTPs, 2FA secrets and photo/selfie images are not included.' })},"collections":{`);

    for (let ci = 0; ci < names.length; ci++) {
      const name = names[ci];
      const strip = STRIP[name] || [];
      const projection = Object.fromEntries(strip.map((f) => [f, 0]));
      await write(`${ci ? ',' : ''}${JSON.stringify(name)}:[`);
      const cursor = db.collection(name).find({}, { projection }).batchSize(500);
      let first = true;
      for await (const doc of cursor) {
        await write((first ? '' : ',') + JSON.stringify(doc));
        first = false;
      }
      await write(']');
    }
    await write('}}');
    res.end();
  } catch (error) {
    console.error('[downloadBackup Error]:', error.message);
    if (!started) return fail(res, 500, 'Backup failed');
    res.destroy(error); // the browser sees a failed download instead of a broken file
  }
};
