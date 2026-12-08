/**
 * ID CARD DESIGN — "Classic Navy" (idCardClassicNavy.js)
 * Draws the front and back of the ID card on a canvas.
 * The same file lives in admin/src/utils and frontend/src/views/portal: keep the two copies identical.
 *
 * Layout is written in "design units" (one side = 324 × 514, the CR80 card ratio)
 * and scaled up to the real canvas size, so the card looks the same at any resolution.
 */

const DW = 324; // design width of one side
const DH = 514; // design height of one side

const C = {
  navy: '#0f1f52',
  navy2: '#2a4fb8',
  orange: '#f97316',
  orangeSoft: '#fdba74',
  orangeText: '#fb923c',
  ink: '#0f172a',
  muted: '#64748b',
  slot: '#e9edf3',
  tile: '#f1f5f9',
  idBg: '#eef3ff',
  idText: '#1d4ed8'
};

// Fonts: the first name is used when the page has it, otherwise the system font after it.
const FONT = {
  brand: '"Segoe UI", Arial, sans-serif',
  head: 'Poppins, "Segoe UI", Arial, sans-serif',
  body: 'Inter, "Segoe UI", Arial, sans-serif',
  mono: '"JetBrains Mono", Consolas, "Courier New", monospace'
};
const font = (weight, size, family) => `${weight} ${size}px ${family}`;

const SIGNATURE = 'M6 26c7-13 13-19 17-17s-6 20-2 20 10-17 14-17-2 13 2 13 8-9 12-9 0 7 4 7 10-6 16-11M62 22c11 0 30-5 50-3';

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—');

const roundRect = (g, x, y, w, h, r) => {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
};

const spacing = (g, px) => { if ('letterSpacing' in g) g.letterSpacing = `${px}px`; };

const fit = (g, value, maxW) => {
  let v = String(value ?? '');
  if (g.measureText(v).width <= maxW) return v;
  while (v.length > 3 && g.measureText(`${v}…`).width > maxW) v = v.slice(0, -1);
  return `${v}…`;
};

/** draw wrapped text; returns the baseline after the last line */
const wrap = (g, text, x, y, maxW, lineH, maxLines = 2) => {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  let line = '';
  let lines = 0;
  for (let i = 0; i < words.length; i += 1) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (g.measureText(test).width > maxW && line) {
      lines += 1;
      if (lines === maxLines) { g.fillText(fit(g, `${line} ${words.slice(i).join(' ')}`, maxW), x, y); return y + lineH; }
      g.fillText(line, x, y);
      line = words[i];
      y += lineH;
    } else line = test;
  }
  if (line) g.fillText(line, x, y);
  return y + lineH;
};

const cover = (g, img, x, y, w, h) => {
  const s = Math.max(w / img.width, h / img.height);
  g.drawImage(img, x + (w - img.width * s) / 2, y + (h - img.height * s) / 2, img.width * s, img.height * s);
};

const slot = (g) => {
  g.fillStyle = C.slot;
  roundRect(g, DW / 2 - 26, 11, 52, 9, 4.5);
  g.fill();
};

const footer = (g, color) => {
  g.fillStyle = C.navy;
  g.fillRect(0, DH - 30, DW, 30);
  g.fillStyle = color;
  g.font = font(600, 11, FONT.head);
  g.textAlign = 'center';
  spacing(g, 0.9);
  g.fillText('codegurru.in', DW / 2, DH - 11);
  spacing(g, 0);
  g.textAlign = 'left';
};

/** "CODE GURRU" with GURRU in orange; returns its width */
const brandText = (g, x, y, size, measureOnly = false) => {
  g.font = font(800, size, FONT.brand);
  const a = 'CODE ';
  const wa = g.measureText(a).width;
  const wb = g.measureText('GURRU').width;
  if (!measureOnly) {
    g.fillStyle = '#ffffff';
    g.fillText(a, x, y);
    g.fillStyle = C.orangeText;
    g.fillText('GURRU', x + wa, y);
  }
  return wa + wb;
};

// ---------------------------------------------------------------------------
// FRONT
// ---------------------------------------------------------------------------
function drawFront(g, { card, branch, logo, photo, kind }) {
  roundRect(g, 0, 0, DW, DH, 16);
  g.clip();
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, DW, DH);

  // navy header with the orange arc
  const hd = g.createRadialGradient(48, 0, 0, 48, 0, 380);
  hd.addColorStop(0, C.navy2);
  hd.addColorStop(0.7, C.navy);
  hd.addColorStop(1, C.navy);
  g.fillStyle = hd;
  g.fillRect(0, 0, DW, 196);
  g.fillStyle = C.orange;
  g.beginPath();
  g.ellipse(DW / 2, 231, 201, 80, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(DW / 2, 236, 201, 80, 0, 0, Math.PI * 2);
  g.fill();
  g.fillRect(0, 236, DW, DH - 236);
  slot(g);

  // logo + CODE GURRU + branch, centred as one group
  const branchName = String(branch?.title || '');
  const bw = brandText(g, 0, 0, 19, true);
  g.font = font(500, 11, FONT.body);
  const tw = Math.min(Math.max(bw, g.measureText(branchName).width), DW - 100);
  const gx = (DW - (56 + 10 + tw)) / 2;
  if (logo) {
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.35)';
    g.shadowBlur = 6;
    g.shadowOffsetY = 2;
    g.drawImage(logo, gx, 32, 56, 56);
    g.restore();
  }
  const tx = gx + 66;
  brandText(g, tx, 60, 19);
  g.font = font(500, 11, FONT.body);
  g.fillStyle = 'rgba(255,255,255,0.78)';
  g.fillText(fit(g, branchName, tw), tx, 77);

  g.textAlign = 'center';
  g.fillStyle = C.orangeSoft;
  g.font = font(700, 10.5, FONT.head);
  spacing(g, 2.5);
  g.fillText(kind === 'staff' ? 'STAFF IDENTITY CARD' : 'STUDENT IDENTITY CARD', DW / 2 + 1.25, 114);
  spacing(g, 0);

  // photo with white frame
  const px = DW / 2 - 59;
  g.save();
  g.shadowColor = 'rgba(15,31,82,0.45)';
  g.shadowBlur = 20;
  g.shadowOffsetY = 10;
  g.fillStyle = '#ffffff';
  roundRect(g, px, 122, 118, 142, 18);
  g.fill();
  g.restore();
  g.save();
  roundRect(g, px + 4, 126, 110, 134, 14);
  g.clip();
  if (photo) cover(g, photo, px + 4, 126, 110, 134);
  else {
    g.fillStyle = '#dbe3f0';
    g.fillRect(px + 4, 126, 110, 134);
    g.fillStyle = C.muted;
    g.font = font(700, 54, FONT.head);
    g.textAlign = 'center';
    g.fillText(String(card?.name || 'S').trim().charAt(0).toUpperCase(), DW / 2, 212);
  }
  g.restore();

  // name (up to 2 lines)
  g.textAlign = 'center';
  g.fillStyle = C.navy;
  g.font = font(700, 22, FONT.head);
  const afterName = wrap(g, card?.name, DW / 2, 302, DW - 40, 27, 2);
  const shift = afterName - 329; // > 0 when the name took two lines

  // ID pill
  const idText = String(card?.studentId || '');
  g.font = font(700, 12, FONT.mono);
  spacing(g, 0.5);
  const pw = g.measureText(idText).width + 26;
  const py = 317 + shift;
  g.fillStyle = C.idBg;
  roundRect(g, DW / 2 - pw / 2, py, pw, 24, 12);
  g.fill();
  g.fillStyle = C.idText;
  g.fillText(idText, DW / 2 + 0.25, py + 16.5);
  spacing(g, 0);
  g.textAlign = 'left';

  // detail rows
  const rows = kind === 'staff'
    ? [
        ['Designation', card?.courseName || '—'],
        ['Phone', card?.phone ? `+91 ${card.phone}` : '—'],
        ['Blood group', card?.bloodGroup || '—'],
        ['Valid till', fmtDate(card?.validTill)]
      ]
    : [
        ['Course', card?.courseName || '—'],
        ['Batch', card?.batchCode || '—'],
        ['Admission', card?.admissionNo || '—'],
        ['Valid till', fmtDate(card?.validTill)]
      ];
  const step = shift > 0 ? 22 : 25;
  let y = 370 + shift;
  for (const [k, v] of rows) {
    g.fillStyle = C.muted;
    g.font = font(400, 12, FONT.body);
    g.fillText(k, 26, y);
    g.fillStyle = C.ink;
    g.font = font(600, 12, FONT.body);
    g.fillText(fit(g, v, DW - 26 - 120), 120, y);
    y += step;
  }

  footer(g, C.orangeSoft);
}

// ---------------------------------------------------------------------------
// BACK
// ---------------------------------------------------------------------------
function drawBack(g, { card, branch, logo, qr, kind }) {
  roundRect(g, 0, 0, DW, DH, 16);
  g.clip();
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, DW, DH);

  // header
  g.fillStyle = C.navy;
  g.fillRect(0, 0, DW, 82);
  slot(g);
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(38, 48, 20, 0, Math.PI * 2);
  g.fill();
  if (logo) g.drawImage(logo, 38 - 15.6, 48 - 15.6, 31.2, 31.2);
  brandText(g, 68, 47, 15);
  g.font = font(500, 10.5, FONT.body);
  g.fillStyle = 'rgba(255,255,255,0.78)';
  g.fillText(fit(g, branch?.title || '', DW - 88), 68, 63);

  const h6 = (text, y) => {
    g.fillStyle = C.orange;
    g.font = font(700, 9.5, FONT.head);
    spacing(g, 1.7);
    g.fillText(text, 20, y);
    spacing(g, 0);
  };

  // instructions
  let y = 107;
  h6('INSTRUCTIONS', y);
  y += 19;
  const rules = [
    'Carry this card every day in the institute.',
    'This card is not transferable.',
    kind === 'staff' && card?.emergencyContact ? `Emergency contact: ${card.emergencyContact}` : 'Show it to staff whenever asked.',
    'If found, please return it to the address below.'
  ];
  for (const r of rules) {
    g.fillStyle = C.orange;
    g.beginPath();
    g.arc(23, y - 4, 3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = C.ink;
    g.font = font(400, 11, FONT.body);
    y = wrap(g, r, 34, y, DW - 54, 16, 2) + 3;
  }

  // institute
  y += 11;
  h6('INSTITUTE', y);
  y += 20;
  g.fillStyle = C.ink;
  g.font = font(600, 12, FONT.body);
  y = wrap(g, branch?.title || '', 20, y, DW - 40, 17, 1);
  g.fillStyle = C.muted;
  g.font = font(400, 11, FONT.body);
  y = wrap(g, branch?.address || '', 20, y, DW - 40, 16, 2);
  const contact = [branch?.phone ? `+91 ${String(branch.phone).replace(/^\+?91\s*/, '')}` : '', branch?.email].filter(Boolean).join(' · ');
  if (contact) y = wrap(g, contact, 20, y, DW - 40, 16, 1);

  // verify box
  const boxY = Math.min(Math.max(y + 2, 296), 330);
  g.fillStyle = C.tile;
  roundRect(g, 20, boxY, DW - 40, 96, 12);
  g.fill();
  let tx = 30;
  if (qr) {
    g.fillStyle = '#ffffff';
    roundRect(g, 30, boxY + 10, 76, 76, 8);
    g.fill();
    g.drawImage(qr, 35, boxY + 15, 66, 66);
    tx = 118;
  }
  g.fillStyle = C.muted;
  g.font = font(400, 9.5, FONT.body);
  g.fillText('Scan to verify', tx, boxY + 30);
  g.fillStyle = C.ink;
  g.font = font(700, 13, FONT.mono);
  g.fillText(fit(g, card?.studentId || '', DW - 20 - 10 - tx), tx, boxY + 48);
  g.fillStyle = C.muted;
  g.font = font(400, 9.5, FONT.body);
  g.fillText(`Issued ${fmtDate(card?.issuedOn)}`, tx, boxY + 64);
  g.fillText(`Valid till ${fmtDate(card?.validTill)}`, tx, boxY + 78);

  // signature
  g.save();
  g.translate(184, 420);
  g.scale(104 / 120, 32 / 36);
  g.strokeStyle = C.ink;
  g.lineWidth = 1.6;
  g.lineCap = 'round';
  g.stroke(new Path2D(SIGNATURE));
  g.restore();
  g.strokeStyle = C.muted;
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(168, 456.5);
  g.lineTo(304, 456.5);
  g.stroke();
  g.fillStyle = C.muted;
  g.font = font(400, 9.5, FONT.body);
  g.textAlign = 'center';
  g.fillText('Authorised Signatory', 236, 470);
  g.textAlign = 'left';

  footer(g, C.orange);
}

/**
 * Draw front (left) and back (right) of the card.
 * @param g      2D context of a canvas at least (W * 2 + gap) × H
 * @param opts   { card, branch, logo, photo, qr, W, H, gap } — logo/photo/qr are loaded images or null
 *               card.kind: 'student' (default) or 'staff'
 */
export function drawClassicNavyCard(g, { card, branch, logo, photo, qr, W, H, gap }) {
  const kind = card?.kind === 'staff' ? 'staff' : 'student';
  const sx = W / DW;
  const sy = H / DH;

  g.save();
  g.scale(sx, sy);
  drawFront(g, { card, branch, logo, photo, kind });
  g.restore();

  g.save();
  g.translate(W + gap, 0);
  g.scale(sx, sy);
  drawBack(g, { card, branch, logo, qr, kind });
  g.restore();
}
