/**
 * Chat photos: check an uploaded data URL, store it, send it back.
 * The browser shrinks photos before sending (max ~1280 px JPEG), so 300 KB is plenty.
 */
import mongoose from 'mongoose';
import { ChatPhoto } from '../models/ChatPhoto.js';

export const PHOTO_MIN = 1024;
export const PHOTO_MAX = 300 * 1024;
const PREFIX = 'db:';

/** data:image/...;base64,... → { buf, mime } or { error } */
export const readChatPhoto = (dataUrl) => {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return { error: 'Photo must be a JPG, PNG or WebP image.' };
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < PHOTO_MIN) return { error: 'The photo is not clear. Please choose another.' };
  if (buf.length > PHOTO_MAX) return { error: 'The photo is too large (300 KB max after shrinking).' };
  const jpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const png = buf[0] === 0x89 && buf.slice(1, 4).toString('ascii') === 'PNG';
  const webp = buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
  if (!jpeg && !png && !webp) return { error: 'The file is not a valid photo.' };
  const real = jpeg ? 'image/jpeg' : png ? 'image/png' : 'image/webp';
  return { buf, mime: real };
};

export const storeChatPhoto = async ({ studentRef, branchCode, photo }) => {
  const doc = await ChatPhoto.create({ studentRef, branchCode: branchCode || '', mime: photo.mime, size: photo.buf.length, data: photo.buf });
  return `${PREFIX}${doc._id}`;
};

/** The photo id inside a message attachmentUrl, or '' */
export const photoIdOf = (attachmentUrl) => {
  const s = String(attachmentUrl || '');
  const id = s.startsWith(PREFIX) ? s.slice(PREFIX.length) : '';
  return mongoose.Types.ObjectId.isValid(id) ? id : '';
};

/** Send the photo if it belongs to this student's chat */
export const sendChatPhoto = async (res, { photoId, studentRef }) => {
  if (!mongoose.Types.ObjectId.isValid(photoId)) return res.status(404).json({ success: false, message: 'Photo not found' });
  const p = await ChatPhoto.findOne({ _id: photoId, studentRef }).lean();
  if (!p) return res.status(404).json({ success: false, message: 'Photo no longer available' });
  res.setHeader('Content-Type', p.mime || 'image/jpeg');
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'");
  return res.end(Buffer.from(p.data.buffer || p.data));
};
