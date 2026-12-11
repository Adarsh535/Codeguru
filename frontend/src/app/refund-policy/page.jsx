import React from 'react';

export const metadata = {
  title: 'Refund & Cancellation Policy | CodeGurru Academy',
  description: 'Refund, cancellation, and fee payment policies for UKVK Services Technologies Private Limited (operating as Code Gurru).'
};

export default function RefundPolicyPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 text-slate-800 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight font-heading">
          Refund &amp; Cancellation Policy
        </h1>
        <p className="text-xs text-slate-500 mt-1">Last updated: October 2026</p>
      </div>

      <div className="bg-orange-50 border border-orange-200 p-4 rounded-2xl text-xs text-orange-800 font-medium">
        <strong>Notice:</strong> This document outlines the refund, batch transfer, and cancellation guidelines for student admissions at <strong>UKVK Services Technologies Private Limited (operating as Code Gurru)</strong>.
      </div>

      <section className="space-y-4 text-sm leading-relaxed">
        <div>
          <h2 className="text-lg font-bold text-slate-900 mb-1">1. Entity &amp; Course Fee Payments</h2>
          <p>
            All training admissions, fee collections, and student receipts are issued by <strong>UKVK Services Technologies Private Limited (operating as Code Gurru)</strong> (CIN: U82990UP2024PTC210641), Registered Office: 2/4/119, Murai Tola, Faizabad, Uttar Pradesh – 224001, India. Course registration fees and installment deposits must be verified through official UPI transaction references or bank transfers.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-900 mb-1">2. Cancellation Prior to Batch Commencement</h2>
          <p>
            Students requesting cancellation before batch start dates may be eligible for a refund minus administrative processing charges, subject to formal review and verification.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-900 mb-1">3. Batch Transfer &amp; Rescheduling</h2>
          <p>
            In cases of academic emergencies or schedule conflicts, students may request a one-time batch timing transfer to an upcoming cohort without forfeiting paid tuition fees.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-900 mb-1">4. Contact &amp; Refund Requests</h2>
          <p>
            To submit a formal fee refund or batch transfer request, please email us along with your enrollment reference details:
            <br />
            <strong>UKVK Services Technologies Private Limited (operating as Code Gurru)</strong>
            <br />
            Registered Office: 2/4/119, Murai Tola, Faizabad, Uttar Pradesh – 224001, India
            <br />
            Campus: Near Saket College Petrol Pump, Ayodhya, Uttar Pradesh – 224123, India
            <br />
            Email: <a href="mailto:info@codegurru.in" className="text-orange-600 underline">info@codegurru.in</a> | Phone: +91 72388 29360
          </p>
        </div>
      </section>
    </div>
  );
}
