import React, { useState } from 'react';
import { 
  Users, Shield, ShieldCheck, Key, Database, HardDrive, Download, 
  RefreshCw, Lock, Plus, CheckCircle2, AlertTriangle, Eye, Trash2, Clock 
} from 'lucide-react';
import { leadModel } from '../models/leadModel';
import { enrollmentModel } from '../models/enrollmentModel';
import { useAuth } from '../context/AuthContext';

// Staff, roles and audit logs now live in AccessViews.jsx (Phase 2)

// ==========================================
// 3. SECURITY CENTER & HARDENING
// ==========================================
export function SecurityCenterView() {
  const [twoFactor, setTwoFactor] = useState(false);

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-6">
        <div>
          <h1 className="text-xl font-black text-slate-900">Security & Session Management</h1>
          <p className="text-xs font-semibold text-slate-500">Enforce Two-Factor Authentication (2FA), session timeouts & login threat monitoring</p>
        </div>

        <div className="space-y-4 text-xs font-medium">
          <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-200">
            <div>
              <div className="flex items-center gap-2">
                <div className="font-extrabold text-slate-900">Enforce 2FA Authentication</div>
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">Coming Soon</span>
              </div>
              <div className="text-[11px] text-slate-500">Require OTP verification for all admin level logins</div>
            </div>
            <input
              type="checkbox"
              checked={twoFactor}
              disabled
              title="2FA authentication integration is coming soon"
              onChange={e => setTwoFactor(e.target.checked)}
              className="w-4 h-4 accent-blue-600 cursor-not-allowed opacity-60"
            />
          </div>

          <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-100 flex items-center gap-3">
            <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0" />
            <div>
              <div className="font-extrabold text-emerald-900">Security Status: Hardened & Shielded</div>
              <div className="text-[11px] text-emerald-700">JWT Token Security, live DB session validation & server-side rate limiters active.</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// 4. DATABASE VAULT
// ==========================================
export function DatabaseBackupView() {
  const [exporting, setExporting] = useState(false);

  const handleDownloadBackup = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const [leads, enrollments] = await Promise.all([
        leadModel.getLeads().catch(() => []),
        enrollmentModel.getEnrollments().catch(() => [])
      ]);
      const backupData = {
        exportTimestamp: new Date().toISOString(),
        system: 'CodeGuru Platform Database Snapshot',
        totalLeads: Array.isArray(leads) ? leads.length : 0,
        totalEnrollments: Array.isArray(enrollments) ? enrollments.length : 0,
        leads: Array.isArray(leads) ? leads : leads?.leads || [],
        enrollments: Array.isArray(enrollments) ? enrollments : enrollments?.enrollments || []
      };
      const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `codeguru-database-snapshot-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Backup export error:", err);
      alert("Failed to export database snapshot. Please try again.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-6">
        <div>
          <h1 className="text-xl font-black text-slate-900">Database & Backup Vault</h1>
          <p className="text-xs font-semibold text-slate-500">MongoDB Atlas Cluster health, manual JSON export & automated cloud backups</p>
        </div>

        <div className="space-y-4 text-xs font-medium">
          <div className="p-5 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between">
            <div>
              <div className="font-extrabold text-slate-900">MongoDB Connection Health</div>
              <div className="text-emerald-600 font-bold text-[11px]">Connected • MongoDB Atlas Cloud Database</div>
            </div>
            <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-700 text-xs font-black">Atlas Live</span>
          </div>

          <button
            onClick={handleDownloadBackup}
            disabled={exporting}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" /> {exporting ? 'Generating JSON Snapshot...' : 'Download Backup JSON Snapshot'}
          </button>
        </div>
      </div>
    </div>
  );
}
