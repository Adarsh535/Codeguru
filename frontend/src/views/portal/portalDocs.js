/**
 * STUDENT PORTAL DOCUMENTS
 *   printHtml()          → print a document in a hidden frame (student picks "Save as PDF")
 *   receiptHtml()        → fee receipt / tax invoice
 *   certificateHtml()    → course completion certificate (with verify link)
 *   drawIdCard()         → ID card front + back on a canvas (PNG download / print)
 * QR codes are made in the browser (qrcode package), never by an outside service.
 */
import QRCode from 'qrcode';
import { drawClassicNavyCard } from './idCardClassicNavy';

/** QR image (data URL) for a link; '' if it cannot be made */
export const qrDataUrl = (text, width = 320) => QRCode.toDataURL(String(text), { margin: 1, width, errorCorrectionLevel: 'M' }).catch(() => '');
export const certificateVerifyUrl = (certNo, origin) => `${origin}/verify/${encodeURIComponent(certNo)}`;
export const idCardVerifyUrl = (card, origin) => (card?.studentId && card?.verifyKey
  ? `${origin}/verify-id/${encodeURIComponent(card.studentId)}?k=${encodeURIComponent(card.verifyKey)}`
  : '');

export const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MODE = { cash: 'Cash', upi: 'UPI', bank: 'Bank transfer', card: 'Card', cheque: 'Cheque' };

/** Print an HTML document without a popup (works on phones too) */
export const printHtml = (html, title = 'Code Guru') => {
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
  const go = () => {
    try {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    } catch {
      /* ignore */
    }
  };
  // wait for images (logo / photo) before printing
  const imgs = [...doc.images];
  if (!imgs.length) setTimeout(go, 250);
  else Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = r; i.onerror = r; })))).then(() => setTimeout(go, 150));
};

const shell = (title, body, css = '') => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:'Segoe UI',Arial,sans-serif;color:#0f172a;-webkit-print-color-adjust:exact;print-color-adjust:exact}
${css}
</style></head><body>${body}</body></html>`;

// ---------------------------------------------------------------------------
// RECEIPT
// ---------------------------------------------------------------------------
export const receiptHtml = (r, origin) => {
  const p = r.payment;
  const title = r.isTaxInvoice ? 'TAX INVOICE / FEE RECEIPT' : 'FEE RECEIPT';
  const gstRows = r.isTaxInvoice ? `
    <tr><td>Taxable value (SAC ${esc(r.gst.sac)})</td><td class="r">${rupees(r.gst.taxable)}</td></tr>
    <tr><td>CGST @ ${r.gst.cgstRate}%</td><td class="r">${rupees(r.gst.cgst)}</td></tr>
    <tr><td>SGST @ ${r.gst.sgstRate}%</td><td class="r">${rupees(r.gst.sgst)}</td></tr>` : '';
  const fee = r.fee ? `
    <table class="t mt"><tr><th colspan="2">Fee account (${esc(r.fee.admissionNo)})</th></tr>
      <tr><td>Total course fee</td><td class="r">${rupees(r.fee.fee)}</td></tr>
      <tr><td>Paid till this receipt</td><td class="r">${rupees(r.fee.paidTillThis)}</td></tr>
      <tr><td>Balance after this receipt</td><td class="r b">${rupees(r.fee.balanceAfterThis)}</td></tr>
      ${r.fee.balanceNow > 0 && r.fee.nextDueDate ? `<tr><td>Next instalment</td><td class="r">${rupees(r.fee.nextDueAmount)} by ${fmtDate(r.fee.nextDueDate)}</td></tr>` : ''}
    </table>` : '';
  return shell(`${p.receiptNo} – Code Guru`, `
  <div class="page">
    <div class="head">
      <img src="${origin}/logo-icon.png" alt="" class="logo"/>
      <div><div class="brand">${esc(r.branch.title)}</div><div class="muted">${esc(r.branch.address)}</div>
      <div class="muted">${esc(r.branch.phone)}${r.branch.email ? ' · ' + esc(r.branch.email) : ''}</div>
      ${r.branch.gstNo ? `<div class="muted">GSTIN: ${esc(r.branch.gstNo)}</div>` : ''}</div>
      <div class="doc"><div class="dt">${title}</div><div><b>No:</b> ${esc(p.receiptNo)}</div><div><b>Date:</b> ${fmtDate(p.paidOn)}</div></div>
    </div>
    <table class="t">
      <tr><td class="k">Student</td><td><b>${esc(r.student.name)}</b> (${esc(r.student.studentId)})</td></tr>
      <tr><td class="k">Mobile</td><td>+91 ${esc(r.student.phone)}</td></tr>
      ${r.student.address ? `<tr><td class="k">Address</td><td>${esc(r.student.address)}</td></tr>` : ''}
      <tr><td class="k">Course</td><td>${esc(r.course)}</td></tr>
      <tr><td class="k">Paid by</td><td>${esc(MODE[p.mode] || p.mode)}${p.reference ? ' · Ref ' + esc(p.reference) : ''}</td></tr>
    </table>
    <table class="t mt">${gstRows}
      <tr class="total"><td>Amount received</td><td class="r">${rupees(r.amount)}</td></tr>
    </table>
    <div class="words">Rupees ${esc(r.amountInWords)} only</div>
    ${fee}
    <div class="foot"><div class="muted">This is a computer generated receipt and does not need a signature.<br/>Fees once paid are subject to the institute refund policy.</div>
    <div class="sign"><div class="line"></div>Authorised Signatory</div></div>
  </div>`, `
    .page{max-width:760px;margin:24px auto;padding:28px;border:1px solid #e2e8f0;border-radius:14px}
    .head{display:flex;gap:14px;align-items:flex-start;border-bottom:3px solid #f59e0b;padding-bottom:14px;margin-bottom:16px}
    .logo{width:58px;height:58px;object-fit:contain}.brand{font-size:20px;font-weight:800}.muted{font-size:11px;color:#64748b}
    .doc{margin-left:auto;text-align:right;font-size:12px}.dt{font-weight:800;color:#1d4ed8;font-size:13px;margin-bottom:4px}
    .t{width:100%;border-collapse:collapse;font-size:13px}.t td,.t th{padding:8px 10px;border-bottom:1px solid #f1f5f9;text-align:left}
    .t th{background:#f8fafc;font-size:11px;text-transform:uppercase;color:#475569}.k{color:#64748b;width:120px}.r{text-align:right}.b{font-weight:800}
    .total td{font-size:16px;font-weight:800;background:#ecfdf5;color:#047857}.mt{margin-top:14px}
    .words{font-size:12px;font-style:italic;color:#334155;margin-top:8px}
    .foot{display:flex;justify-content:space-between;align-items:flex-end;margin-top:36px}.sign{text-align:center;font-size:12px;color:#334155}
    .line{width:170px;border-top:1px solid #94a3b8;margin-bottom:4px}
    @media print{.page{border:0;margin:0;max-width:none}@page{size:A4;margin:12mm}}`);
};

// ---------------------------------------------------------------------------
// CERTIFICATE
// ---------------------------------------------------------------------------
const fmtDateNumeric = (d) => {
  if (!d) return '—';
  const dt = new Date(d);
  return `${String(dt.getDate()).padStart(2, '0')}-${String(dt.getMonth() + 1).padStart(2, '0')}-${dt.getFullYear()}`;
};

const FLOURISH_SVG = `<svg viewBox="0 0 100 100"><path d="M3 46 L3 3 L46 3" fill="none" stroke="#C9A13B" stroke-width="2.4"/><path d="M3 60 L3 3 L60 3" fill="none" stroke="#C9A13B" stroke-width="1"/><circle cx="3" cy="3" r="3.4" fill="#C9A13B"/><path d="M16 16 C 30 10 16 32 28 30 C 34 29 30 20 20 18" fill="none" stroke="#C9A13B" stroke-width="1.3"/><path d="M34 3 C 46 3 52 9 50 18" fill="none" stroke="#C9A13B" stroke-width="1"/><path d="M3 34 C 3 46 9 52 18 50" fill="none" stroke="#C9A13B" stroke-width="1"/><circle cx="24" cy="24" r="2" fill="#C9A13B" opacity=".6"/></svg>`;

/** Ornate "internship completion" certificate, matching the printed design used admin-side. */
export const certificateHtml = (c, origin, qr = '') => {
  const months = c.durationMonths || 3;
  const location = c.branch?.city || c.branch?.title || '';
  return shell(`${c.certNo} – Certificate`, `
  <div class="page"><div class="frame">
    <div class="corner tl">${FLOURISH_SVG}</div><div class="corner tr">${FLOURISH_SVG}</div><div class="corner bl">${FLOURISH_SVG}</div><div class="corner br">${FLOURISH_SVG}</div>
    <h1>Certificate</h1>
    <div class="h2">of Internship Completion</div>
    <div class="certno">Certificate No: ${esc(c.certNo)}</div>
    <div class="sub">This is to certify that</div>
    <div class="name">${esc(c.studentName)}</div>
    <div class="body">
      has successfully completed their <b>${months}-month internship</b> in the domain of <b>${esc(c.courseName)}</b><br>
      at <b>Bijli Wala Aya, a service brand of UKVK Services Technologies Pvt. Ltd.</b>
      <br><br>
      During this period, they demonstrated dedication, a willingness to learn, and contributed effectively to the tasks assigned.
      Their performance was satisfactory, and they showed good potential in understanding the basics of <b>${esc(c.courseName)}</b>
      with hands-on experience in modern technologies.
    </div>
    <div class="foot">
      <div class="stamp"><div class="ring1"></div><div class="ring2"></div><span>BIJLI<br/>WALA<br/>AYA</span></div>
      <div class="sign"><div class="scribble">Kishan Pandey</div><div class="line">Kishan Pandey</div><div class="role">Authorized Signatory</div></div>
      <div class="seal"><div class="coin"><div class="inner">★</div></div><div class="tails"><i></i><i></i></div></div>
      <div class="meta">${qr ? `<img class="qr" src="${qr}" alt=""/>` : ''}${esc(fmtDateNumeric(c.issueDate))}<br/>${esc(location)}</div>
    </div>
  </div></div>`, `
    @page{size:A4 landscape;margin:0}
    body{background:#fff;font-family:Georgia,'Times New Roman',serif;color:#14213D}
    .page{width:297mm;height:210mm;padding:10mm}
    .frame{width:100%;height:100%;border:2mm solid #0F1E3D;outline:0.8mm solid #C9A13B;outline-offset:-5mm;padding:10mm 16mm 8mm;display:flex;flex-direction:column;align-items:center;text-align:center;position:relative;background:#FFFEFB}
    .corner{position:absolute;width:26mm;height:26mm;opacity:.9}
    .corner svg{width:100%;height:100%}
    .tl{top:4mm;left:4mm}
    .tr{top:4mm;right:4mm;transform:scaleX(-1)}
    .bl{bottom:4mm;left:4mm;transform:scaleY(-1)}
    .br{bottom:4mm;right:4mm;transform:scale(-1,-1)}
    .certno{font-family:Arial,sans-serif;font-size:11px;font-weight:700;color:#0F1E3D;margin-top:2mm;letter-spacing:.5px}
    h1{margin:5mm 0 0;font-size:40px;letter-spacing:6px;color:#0F1E3D;text-transform:uppercase;font-weight:400}
    .h2{font-size:15px;letter-spacing:2px;color:#4B5070;text-transform:uppercase;margin-top:1mm}
    .sub{font-size:14px;color:#4B5070;margin-top:6mm}
    .name{margin:4mm 0 1mm;font-family:'Brush Script MT','Segoe Script',cursive;font-size:46px;font-weight:400;color:#1E2A52;border-bottom:1px solid #C9A13B;padding:0 14mm 2mm}
    .body{max-width:190mm;font-size:13.5px;line-height:1.85;color:#28304A;margin-top:5mm}
    .body b{color:#0F1E3D}
    .foot{margin-top:auto;width:100%;display:grid;grid-template-columns:1fr 1.3fr 1fr 1.2fr;align-items:end;gap:6mm;font-family:Arial,sans-serif}
    .stamp{width:24mm;height:24mm;border-radius:50%;margin:0 auto;position:relative;display:flex;align-items:center;justify-content:center;transform:rotate(-7deg)}
    .stamp .ring1{position:absolute;inset:0;border-radius:50%;border:1.4px solid #1E3A7A}
    .stamp .ring2{position:absolute;inset:2.2mm;border-radius:50%;border:1px dashed #1E3A7A}
    .stamp span{font-size:7.5px;font-weight:800;letter-spacing:1px;text-align:center;color:#1E3A7A;line-height:1.35}
    .sign{text-align:center}
    .sign .scribble{font-family:'Brush Script MT','Segoe Script',cursive;font-size:22px;color:#1E2A52;line-height:1;margin-bottom:1mm}
    .sign .line{border-top:1px solid #14213D;margin:0 4mm 4px;padding-top:4px;font-weight:700;font-size:12px;color:#14213D}
    .sign .role{font-size:10px;color:#4B5070}
    .seal{width:22mm;height:22mm;margin:0 auto;position:relative}
    .seal .coin{width:20mm;height:20mm;border-radius:50%;margin:0 auto;background:repeating-conic-gradient(from 0deg,#F6D776 0deg 9deg,#C9A13B 9deg 18deg);border:0.5px solid #8a6a1a;display:flex;align-items:center;justify-content:center}
    .seal .coin .inner{width:13mm;height:13mm;border-radius:50%;background:radial-gradient(circle at 35% 30%,#F6D776,#C9A13B 70%);border:0.6px solid #8a6a1a;display:flex;align-items:center;justify-content:center;color:#6b4f0c;font-size:11px}
    .seal .tails{position:absolute;bottom:-9mm;left:50%;transform:translateX(-50%);width:14mm;display:flex;justify-content:space-between}
    .seal .tails i{width:5mm;height:11mm;background:#C9A13B;clip-path:polygon(0 0,100% 0,100% 75%,50% 100%,0 75%);display:block}
    .meta{text-align:right;font-size:11px;color:#28304A}
    .meta .qr{width:16mm;height:16mm;float:right;margin-left:3mm}`);
};

// ---------------------------------------------------------------------------
// ID CARD (canvas) — vertical CR80 card, front and back side by side
// ---------------------------------------------------------------------------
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
    loadImg(`${origin}/logo-icon.png`),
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

/** Print the ID card at real size (54 × 85.6 mm per side) */
export const printIdCard = (canvas, title) => {
  const url = canvas.toDataURL('image/png');
  printHtml(shell(title, `<div class="wrap"><img src="${url}" alt="ID card"/><p>Cut along the edges and fold in the middle, or print on PVC card.</p></div>`, `
    @page{size:A4;margin:12mm}.wrap{text-align:center;padding-top:10mm}img{width:${54 * 2 + 4}mm;height:85.6mm}p{font-size:10px;color:#64748b}`), title);
};
