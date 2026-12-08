/**
 * SALARY DOCUMENTS (salaryDocs.js)
 * Salary slip, salary payment receipt and advance receipt as plain A4 HTML.
 * "Download PDF" opens the print window; choose "Save as PDF" there (file name = document number).
 */
import { PAY_MODE_LABELS } from '../models/payrollModel';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDay = (k) => (k ? new Date(`${k}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

const CSS = `
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 12px; margin: 0; }
  .doc { max-width: 760px; margin: 0 auto; padding: 8px; position: relative; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1d4ed8; padding-bottom: 10px; }
  .brand { font-size: 20px; font-weight: 800; color: #1d4ed8; }
  .muted { color: #475569; } .small { font-size: 11px; }
  .title { text-align: right; } .title h1 { margin: 0; font-size: 18px; letter-spacing: 1px; }
  .grid { display: flex; gap: 16px; margin: 14px 0; }
  .box { flex: 1; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; }
  .box h3 { margin: 0 0 4px; font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color: #64748b; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; letter-spacing: .5px; }
  td.r, th.r { text-align: right; }
  tr.total td { font-weight: 800; background: #f8fafc; }
  .two { display: flex; gap: 12px; } .two > div { flex: 1; }
  .words { margin-top: 8px; font-weight: 700; }
  .stamp { display: inline-block; margin-top: 10px; padding: 4px 10px; border: 2px solid #16a34a; color: #16a34a; font-weight: 800; border-radius: 6px; letter-spacing: 1px; }
  .stamp.due { border-color: #d97706; color: #d97706; }
  .sign { display: flex; justify-content: space-between; margin-top: 40px; }
  .sign div { width: 40%; border-top: 1px solid #94a3b8; padding-top: 4px; text-align: center; font-size: 11px; }
  .foot { margin-top: 18px; text-align: center; font-size: 10px; color: #64748b; }
`;

const openDoc = (title, body) => {
  const w = window.open('', '_blank', 'width=860,height=1000');
  if (!w) { window.alert('Please allow pop-ups for this site to download the PDF.'); return; }
  w.document.open();
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => { try { w.print(); } catch { /* user can print manually */ } }, 300);
};

const header = (b, docTitle, lines) => `
  <div class="top">
    <div>
      <div class="brand">${esc(b.title)}</div>
      <div class="muted small">${esc(b.address)}</div>
      <div class="muted small">${esc([b.phone, b.email].filter(Boolean).join(' · '))}</div>
    </div>
    <div class="title">
      <h1>${esc(docTitle)}</h1>
      ${lines.map(([k, v]) => `<div class="small"><b>${esc(k)}:</b> ${esc(v)}</div>`).join('')}
    </div>
  </div>`;

const employeeBox = (s) => `
  <div class="box"><h3>Employee</h3>
    <div><b>${esc(s.name)}</b></div>
    <div class="small muted">${esc(s.roleName || '')}${s.branchCode ? ` · Branch ${esc(s.branchCode)}` : ''}</div>
  </div>`;

/** Salary slip (payslip) for one month */
export const downloadSalarySlip = (s) => {
  const c = s.counts || {};
  const earnings = [['Basic salary', s.monthlySalary]];
  if (s.allowance) earnings.push(['Allowance', s.allowance]);
  if (s.bonus) earnings.push([`Bonus / incentive${s.bonusNote ? ` (${s.bonusNote})` : ''}`, s.bonus]);
  const deductions = [];
  if (s.attendanceDeduction) deductions.push([`Leave / absence (${s.lopDays} day${s.lopDays === 1 ? '' : 's'} × ${money(s.perDay)})`, s.attendanceDeduction]);
  if (s.fixedDeduction) deductions.push([s.fixedDeductionLabel || 'Fixed deduction', s.fixedDeduction]);
  if (s.advanceRecovery) deductions.push(['Advance recovered', s.advanceRecovery]);
  if (s.otherDeduction) deductions.push([`Other${s.otherNote ? ` (${s.otherNote})` : ''}`, s.otherDeduction]);
  const totalEarn = earnings.reduce((n, [, v]) => n + v, 0);
  const totalDed = deductions.reduce((n, [, v]) => n + v, 0);
  const rows = Math.max(earnings.length, deductions.length);
  const tableRows = Array.from({ length: rows }, (_, i) => `<tr>
      <td>${esc(earnings[i]?.[0] || '')}</td><td class="r">${earnings[i] ? money(earnings[i][1]) : ''}</td>
      <td>${esc(deductions[i]?.[0] || '')}</td><td class="r">${deductions[i] ? money(deductions[i][1]) : ''}</td></tr>`).join('');
  const paid = s.paidAmount || 0;
  const balance = Math.max(0, s.net - paid);
  const att = [
    ['Days in month', s.daysInMonth], ['Working days', s.workingDays], ['Sundays / holidays', s.offDays],
    ['Present', (c.present || 0) + (c.late || 0)], ['Late marks', c.late || 0], ['Half days', c.half_day || 0],
    ['Leaves', `${c.leave || 0} (paid ${s.paidLeaveUsed || 0})`], ['Absent', c.absent || 0],
    ...(c.notJoined ? [['Before joining', c.notJoined]] : []),
    ...(c.untracked ? [['Before attendance started (paid)', c.untracked]] : []),
    ...(c.upcoming ? [['Days not reached yet (paid)', c.upcoming]] : []),
    ...(s.latePenaltyDays ? [['Late rule cut (days)', s.latePenaltyDays]] : []),
    ['Loss-of-pay days', s.lopDays]
  ];
  const body = `
  <div class="doc">
    ${header(s.branch, 'SALARY SLIP', [['Slip No', s.slipNo || 'Draft'], ['Month', s.monthLabel]])}
    <div class="grid">
      ${employeeBox(s)}
      <div class="box"><h3>Status</h3>
        <div><b>${s.status === 'paid' ? 'Paid' : s.status === 'partial' ? 'Partly paid' : s.status === 'approved' ? 'Approved, not paid yet' : 'Draft'}</b></div>
        <div class="small muted">Approved by ${esc(s.approvedByName || '—')}</div>
      </div>
    </div>
    <div class="two">
      <div>
        <table><tr><th>Earnings</th><th class="r">Amount</th><th>Deductions</th><th class="r">Amount</th></tr>
          ${tableRows}
          <tr class="total"><td>Total earnings</td><td class="r">${money(totalEarn)}</td><td>Total deductions</td><td class="r">${money(totalDed)}</td></tr>
          <tr class="total"><td colspan="3">NET SALARY</td><td class="r">${money(s.net)}</td></tr>
        </table>
        <div class="words">${esc(s.netInWords || '')}</div>
      </div>
    </div>
    <table style="margin-top:14px"><tr><th colspan="4">Attendance</th></tr>
      ${Array.from({ length: Math.ceil(att.length / 2) }, (_, i) => att.slice(i * 2, i * 2 + 2))
        .map((pair) => `<tr>${pair.map((a) => `<td>${esc(a[0])}</td><td class="r">${esc(a[1])}</td>`).join('')}${pair.length === 1 ? '<td></td><td></td>' : ''}</tr>`).join('')}
    </table>
    ${(s.payments || []).length ? `<table style="margin-top:14px"><tr><th>Receipt</th><th>Date</th><th>Mode</th><th>Reference</th><th class="r">Amount</th></tr>
      ${s.payments.map((p) => `<tr><td>${esc(p.receiptNo)}</td><td>${esc(fmtDay(p.date))}</td><td>${esc(PAY_MODE_LABELS[p.mode] || p.mode)}</td><td>${esc(p.reference || '')}</td><td class="r">${money(p.amount)}</td></tr>`).join('')}
      <tr class="total"><td colspan="4">Paid</td><td class="r">${money(paid)}</td></tr></table>` : ''}
    <div class="stamp ${balance > 0 ? 'due' : ''}">${balance > 0 ? `BALANCE DUE ${money(balance)}` : 'FULLY PAID'}</div>
    <div class="sign"><div>Employee signature</div><div>For ${esc(s.branch.title)}</div></div>
    <div class="foot">This is a computer generated salary slip.</div>
  </div>`;
  openDoc(`Salary-Slip-${s.slipNo || s.month}-${s.name}`, body);
};

/** Receipt for one salary payment */
export const downloadSalaryReceipt = (s, p) => {
  const paidTill = (s.payments || []).filter((x) => x.at <= p.at || x.id === p.id).reduce((n, x) => n + x.amount, 0);
  const body = `
  <div class="doc">
    ${header(s.branch, 'SALARY PAYMENT RECEIPT', [['Receipt No', p.receiptNo], ['Date', fmtDay(p.date)]])}
    <div class="grid">
      ${employeeBox(s)}
      <div class="box"><h3>Payment</h3>
        <div><b>${esc(PAY_MODE_LABELS[p.mode] || p.mode)}</b>${p.reference ? ` · Ref ${esc(p.reference)}` : ''}</div>
        <div class="small muted">Paid by ${esc(p.paidByName || '—')}</div>
      </div>
    </div>
    <table><tr><th>Description</th><th class="r">Amount</th></tr>
      <tr><td>Salary for ${esc(s.monthLabel)} (slip ${esc(s.slipNo)})${p.note ? `<div class="small muted">${esc(p.note)}</div>` : ''}</td><td class="r">${money(p.amount)}</td></tr>
      <tr class="total"><td>Amount paid</td><td class="r">${money(p.amount)}</td></tr>
    </table>
    <div class="words">${esc(p.amountInWords || '')}</div>
    <table style="margin-top:14px"><tr><th class="r">Net salary</th><th class="r">Paid till this receipt</th><th class="r">Balance</th></tr>
      <tr><td class="r">${money(s.net)}</td><td class="r">${money(paidTill)}</td><td class="r">${money(Math.max(0, s.net - paidTill))}</td></tr></table>
    <div class="sign"><div>Received by (employee)</div><div>For ${esc(s.branch.title)}</div></div>
    <div class="foot">This is a computer generated receipt.</div>
  </div>`;
  openDoc(`Salary-Receipt-${p.receiptNo}`, body);
};

/** Receipt for a salary advance */
export const downloadAdvanceReceipt = (a) => {
  const body = `
  <div class="doc">
    ${header(a.branch, 'SALARY ADVANCE RECEIPT', [['Receipt No', a.receiptNo], ['Date', fmtDay(a.date)]])}
    <div class="grid">
      <div class="box"><h3>Employee</h3><div><b>${esc(a.name)}</b></div>${a.branchCode ? `<div class="small muted">Branch ${esc(a.branchCode)}</div>` : ''}</div>
      <div class="box"><h3>Payment</h3>
        <div><b>${esc(PAY_MODE_LABELS[a.mode] || a.mode)}</b>${a.reference ? ` · Ref ${esc(a.reference)}` : ''}</div>
        <div class="small muted">Given by ${esc(a.givenByName || '—')}</div>
      </div>
    </div>
    <table><tr><th>Description</th><th class="r">Amount</th></tr>
      <tr><td>Advance against salary${a.note ? `<div class="small muted">${esc(a.note)}</div>` : ''}</td><td class="r">${money(a.amount)}</td></tr>
      <tr class="total"><td>Total</td><td class="r">${money(a.amount)}</td></tr>
    </table>
    <div class="words">${esc(a.amountInWords || '')}</div>
    <p class="small muted">This advance will be recovered from the coming salary.</p>
    <div class="sign"><div>Received by (employee)</div><div>For ${esc(a.branch.title)}</div></div>
    <div class="foot">This is a computer generated receipt.</div>
  </div>`;
  openDoc(`Advance-Receipt-${a.receiptNo}`, body);
};
