/**
 * ID CARD CANVAS (idCardDocs.js)
 * Draws the front+back ID card for both a student card and a staff card
 * (admin side: preview / download / print).
 */
import QRCode from 'qrcode';
import { drawClassicNavyCard } from './idCardClassicNavy';

export const qrDataUrl = (text, width = 320) => QRCode.toDataURL(String(text), { margin: 1, width, errorCorrectionLevel: 'M' }).catch(() => '');
export const idCardVerifyUrl = (card, origin) => (card?.studentId && card?.verifyKey
  ? `${origin}/verify-id/${encodeURIComponent(card.studentId)}?k=${encodeURIComponent(card.verifyKey)}`
  : '');
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—');

const loadImg = (src) => new Promise((resolve) => {
  if (!src) { resolve(null); return; }
  const i = new Image();
  i.onload = () => resolve(i);
  i.onerror = () => resolve(null);
  i.src = src;
});

/**
 * → canvas with front (left) and back (right); W×H per side = 638×1011 (≈ 54×85.6 mm @ 300 dpi).
 * Design: "Classic Navy" (see ./idCardClassicNavy.js).
 * `card.kind`: 'student' (default) or 'staff'.
 *   student rows: Course, Batch, Admission, Valid till
 *   staff rows:   Designation, Phone, Blood group, Valid till (back: emergency contact)
 */
export const drawIdCard = async ({ card, branch, photoUrl, origin }) => {
  const W = 638;
  const H = 1011;
  const GAP = 40;
  const canvas = document.createElement('canvas');
  canvas.width = W * 2 + GAP;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const verifyUrl = idCardVerifyUrl(card, origin);
  const [logo, photo, qr] = await Promise.all([
    // the admin's own copy of the logo: an image from another origin would block PNG download
    loadImg('/logo-icon.png'),
    loadImg(photoUrl),
    verifyUrl ? qrDataUrl(verifyUrl, 360).then(loadImg) : Promise.resolve(null)
  ]);
  drawClassicNavyCard(g, { card, branch, logo, photo, qr, W, H, gap: GAP });
  return canvas;
};

export const downloadCanvas = (canvas, filename) => new Promise((resolve) => {
  canvas.toBlob((blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); resolve(); }, 500);
  }, 'image/png');
});

const shell = (title, body, css = '') => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
<style>*{box-sizing:border-box}body{margin:0;font-family:'Segoe UI',Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}${css}</style></head><body>${body}</body></html>`;

const printHtml = (html, title = 'Code Guru') => {
  const old = document.getElementById('cg-print-frame');
  if (old) old.remove();
  const frame = document.createElement('iframe');
  frame.id = 'cg-print-frame';
  frame.title = title;
  Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
  document.body.appendChild(frame);
  const doc = frame.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();
  const go = () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch { /* ignore */ } };
  const imgs = [...doc.images];
  if (!imgs.length) setTimeout(go, 250);
  else Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = r; i.onerror = r; })))).then(() => setTimeout(go, 150));
};

/** Print the ID card at real size (54 × 85.6 mm per side) */
export const printIdCard = (canvas, title) => {
  const url = canvas.toDataURL('image/png');
  printHtml(shell(title, `<div class="wrap"><img src="${url}" alt="ID card"/><p>Cut along the edges and fold in the middle, or print on PVC card.</p></div>`, `
    @page{size:A4;margin:12mm}.wrap{text-align:center;padding-top:10mm}img{width:${54 * 2 + 4}mm;height:85.6mm}p{font-size:10px;color:#64748b}`), title);
};
