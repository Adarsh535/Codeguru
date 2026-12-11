import React from 'react';

export const metadata = {
  title: 'Terms & Conditions | CodeGurru Academy',
  description: 'Terms and Conditions of service and training enrollment for UKVK Services Technologies Private Limited (operating as Code Gurru).'
};

export default function TermsPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 text-slate-800 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight font-heading">
          Terms &amp; Conditions
        </h1>
        <p className="text-xs text-slate-500 mt-1">Last updated: October 2026</p>
      </div>

      <div className="bg-orange-50 border border-orange-200 p-4 rounded-2xl text-xs text-orange-800 font-medium">
        <strong>Notice:</strong> These terms govern your use of the CodeGurru website, course enrollments, software development services, and academic facilities operated by <strong>UKVK Services Technologies Private Limited (operating as Code Gurru)</strong>.
      </div>

      <section className="space-y-4 text-sm leading-relaxed">
        <div>
          <h2 className="text-lg font-bold text-slate-900 mb-1">1. Company Information &amp; Acceptance of Terms</h2>
          <p>
            The website and services are operated by <strong>UKVK Services Technologies Private Limited (operating as Code Gurru)</strong> (CIN: U82990UP2024PTC210641, GSTIN: 09AADCU6772D1Z4), having its registered office at 2/4/119, Murai Tola, Faizabad, Uttar Pradesh – 224001, India (Email: <a href="mailto:info@codegurru.in" className="text-amber-600 underline">info@codegurru.in</a>, Phone: +91 72388 29360). By accessing our portal, enrolling in any training course, or engaging our software services, you agree to be bound by these terms.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-900 mb-1">2. Student Code of Conduct &amp; Intellectual Property</h2>
          <p>
            Students enrolled in classroom or online batches must adhere to high academic integrity and respect mentors and peers. All course curriculum, source code materials, and intellectual property remain the exclusive property of UKVK Services Technologies Private Limited (operating as Code Gurru).
          </p>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-900 mb-1">3. Certification &amp; Course Completion</h2>
          <p>
            Official graduation certificates and credentials are issued by UKVK Services Technologies Private Limited only upon satisfactory completion of batch modules, practical project submissions, and required attendance thresholds.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-900 mb-1">4. Modifications to Programs &amp; Governing Law</h2>
          <p>
            UKVK Services Technologies Private Limited reserves the right to update technology curricula, batch timings, and mentor allocations to align with latest software industry standards. These terms are governed by the laws of India, subject to the jurisdiction of courts in Faizabad/Ayodhya, Uttar Pradesh.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-900 mb-1">5. Contact Details</h2>
          <p>
            For any queries or formal notices regarding these terms, please contact us at:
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
