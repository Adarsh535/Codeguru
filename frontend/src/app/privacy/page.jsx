import React from 'react';

export const metadata = {
  title: 'Privacy Policy | CodeGurru Academy',
  description: 'Privacy Policy and data protection terms for UKVK Services Technologies Private Limited (operating as Code Gurru).'
};

export default function PrivacyPolicyPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 text-slate-800 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight font-heading">
          Privacy Policy
        </h1>
        <p className="text-xs text-slate-500 mt-1">Last updated: October 2026</p>
      </div>

      <div className="bg-orange-50 border border-orange-200 p-4 rounded-2xl text-xs text-orange-800 font-medium">
        <strong>Notice:</strong> This privacy policy outlines how <strong>UKVK Services Technologies Private Limited (operating as Code Gurru)</strong> collects, uses, and protects student and visitor personal information.
      </div>

      <section className="space-y-4 text-sm leading-relaxed">
        <div>
          <h2 className="text-lg font-bold text-slate-900 mb-1">1. Entity &amp; Information We Collect</h2>
          <p>
            This privacy policy applies to all services offered by <strong>UKVK Services Technologies Private Limited (operating as Code Gurru)</strong> (CIN: U82990UP2024PTC210641), with its registered office at 2/4/119, Murai Tola, Faizabad, Uttar Pradesh – 224001, India. We collect information you provide directly to us when you fill out course inquiry forms, register for student account OTP authentication, enroll in courses, or contact our support team (name, phone number, email address, city, and course interests).
          </p>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-900 mb-1">2. How We Use Your Information</h2>
          <p>
            We use personal information to deliver our technology educational services, provide student counseling, process batch enrollments, verify student credentials, and communicate course and placement updates.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-900 mb-1">3. Data Security &amp; Storage</h2>
          <p>
            All passwords and sensitive credentials are encrypted using industry-standard cryptographic hashes. Personal data is protected and never sold or traded to third-party commercial brokers.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-bold text-slate-900 mb-1">4. Contact Information &amp; Data Rights</h2>
          <p>
            For privacy-related inquiries, data access, or correction requests, please contact us at:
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
