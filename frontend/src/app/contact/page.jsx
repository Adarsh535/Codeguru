import React from 'react';
import { MapPin, Phone, Mail, Clock, Building2, FileText, Globe } from 'lucide-react';
import { BUSINESS_CONFIG } from '../../config/business';

export const metadata = {
  title: 'Contact Us | Lucknow & Ayodhya Helplines',
  description:
    'Contact Code Gurru (UKVK Services Technologies Private Limited) at Lucknow Head Office or Ayodhya Campus. Call +91 72388 29360 for course admissions, software quotes, or laptop repair pickup.',
  keywords: [
    'Contact CodeGurru',
    'CodeGurru Phone Number',
    'CodeGurru Ayodhya Address',
    'CodeGurru Lucknow Head Office',
    'Laptop Repair Contact Lucknow',
    'IT Training Admission Ayodhya',
    'UKVK Services Technologies Private Limited',
  ],
  alternates: {
    canonical: 'https://codegurru.in/contact',
  },
  openGraph: {
    title: 'Contact CodeGurru | Campus Coordinates & Support Desks',
    description: 'Reach our admissions, IT software consulting, and laptop repair desks in Lucknow and Ayodhya.',
    url: 'https://codegurru.in/contact',
    siteName: 'Code Gurru (UKVK Services Technologies Private Limited)',
    images: [{ url: '/logo.png', width: 800, height: 600, alt: 'Contact CodeGurru' }],
    locale: 'en_IN',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Contact CodeGurru | Lucknow & Ayodhya Campus Helplines',
    description: 'Call +91 72388 29360 for course admissions, software quotes, or laptop repair.',
    images: ['/logo.png'],
  },
};

export default function ContactPage() {
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: 'https://codegurru.in',
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Contact',
        item: 'https://codegurru.in/contact',
      },
    ],
  };

  const contactJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: 'CodeGurru',
    legalName: 'UKVK Services Technologies Private Limited',
    image: 'https://codegurru.in/logo.png',
    telephone: '+91-7238829360',
    email: 'info@codegurru.in',
    url: 'https://codegurru.in/contact',
    address: {
      '@type': 'PostalAddress',
      streetAddress: '2/4/119, Murai Tola',
      addressLocality: 'Faizabad',
      addressRegion: 'Uttar Pradesh',
      postalCode: '224001',
      addressCountry: 'IN',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: 26.7922,
      longitude: 82.1998,
    },
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
        opens: '10:00',
        closes: '19:00',
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(contactJsonLd) }}
      />
      <div className="w-full bg-slate-50 min-h-screen pb-16">
        
        {/* HERO BANNER */}
        <div className="bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 text-white px-4 pt-12 pb-16 text-center select-none">
          <span className="text-amber-400 font-semibold text-xs block mb-2">
            OFFICIAL CAMPUS &amp; SUPPORT HELPDESK
          </span>
          <h1 className="text-3xl sm:text-5xl font-bold font-heading tracking-tight mb-3">
            Contact CodeGurru
          </h1>
          <p className="text-xs sm:text-base text-slate-300 max-w-xl mx-auto font-normal">
            Code Gurru – a unit of UKVK Services Technologies Private Limited | Reach our admissions counsellors, enterprise software leads, or hardware repair specialists.
          </p>
        </div>

        {/* DETAILS CONTAINER */}
        <div data-reveal-stagger className="max-w-3xl mx-auto px-4 -mt-8 relative z-20 space-y-6">

          {/* OFFICIAL COMPANY DETAILS SECTION */}
          <div className="bg-white rounded-[22px] border-2 border-amber-400/80 p-6 shadow-[0_18px_40px_-20px_rgba(15,23,42,0.25)]">
            <div className="flex items-center gap-2 mb-4 pb-3 border-b border-slate-100">
              <Building2 className="w-5 h-5 text-amber-500" />
              <h2 className="text-lg font-bold text-slate-900 font-heading">
                Company Details
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-700">
              <div>
                <span className="text-slate-400 font-medium block">Legal Entity Name</span>
                <strong className="text-sm text-slate-900 font-semibold">UKVK Services Technologies Private Limited</strong>
              </div>

              <div>
                <span className="text-slate-400 font-medium block">Brand Name</span>
                <strong className="text-sm text-slate-900 font-semibold">Code Gurru (CodeGurru)</strong>
              </div>

              <div>
                <span className="text-slate-400 font-medium block">Corporate Identification Number (CIN)</span>
                <strong className="font-mono text-slate-900 font-semibold text-xs">U82990UP2024PTC210641</strong>
              </div>

              <div>
                <span className="text-slate-400 font-medium block">GSTIN</span>
                <strong className="font-mono text-slate-900 font-semibold text-xs">09AADCU6772D1Z4</strong>
              </div>

              <div className="md:col-span-2">
                <span className="text-slate-400 font-medium block">Registered Office</span>
                <p className="text-slate-900 font-medium">2/4/119, Murai Tola, Faizabad, Uttar Pradesh – 224001, India</p>
              </div>

              <div className="md:col-span-2">
                <span className="text-slate-400 font-medium block">Campus / Branch Address</span>
                <p className="text-slate-900 font-medium">Near Saket College Petrol Pump, Ayodhya, Uttar Pradesh – 224123, India</p>
              </div>

              <div>
                <span className="text-slate-400 font-medium block">Official Helplines</span>
                <p className="text-slate-900 font-medium">+91 72388 29360 (primary), +91 72388 29132</p>
              </div>

              <div>
                <span className="text-slate-400 font-medium block">Official Email &amp; Website</span>
                <p className="text-slate-900 font-medium">info@codegurru.in | https://codegurru.in</p>
              </div>
            </div>
          </div>

          {/* AYODHYA BRANCH */}
          <div className="bg-white rounded-[22px] border border-slate-200/90 p-6 shadow-[0_18px_40px_-20px_rgba(15,23,42,0.25)] hover:shadow-[0_24px_50px_-18px_rgba(249,115,22,0.3)] hover:border-orange-300 hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between">
            <div>
              <span className="text-xs font-bold text-orange-600 block mb-1">
                REGIONAL BRANCH &amp; TRAINING CAMPUS
              </span>
              <h2 className="text-lg font-bold text-slate-900 font-heading mb-3">
                {BUSINESS_CONFIG.branches[0].title}
              </h2>

              <div className="space-y-2.5 text-xs text-slate-700 mb-4">
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
                  <div>
                    <strong>Campus Address:</strong> Near Saket College Petrol Pump, Ayodhya, Uttar Pradesh – 224123, India
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <Phone className="w-4 h-4 text-emerald-500 shrink-0" />
                  <div>
                    <strong>Phone:</strong>{' '}
                    <a href={`tel:${BUSINESS_CONFIG.contact.primaryPhone.replace(/\s+/g, '')}`} className="font-bold hover:text-orange-600">
                      {BUSINESS_CONFIG.contact.primaryPhone}
                    </a>{' '}
                    /{' '}
                    <a href={`tel:${BUSINESS_CONFIG.contact.secondaryPhone.replace(/\s+/g, '')}`} className="font-bold hover:text-orange-600">
                      {BUSINESS_CONFIG.contact.secondaryPhone}
                    </a>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-rose-500 shrink-0" />
                  <div>
                    <strong>Email:</strong>{' '}
                    <a href={`mailto:${BUSINESS_CONFIG.contact.email}`} className="font-bold hover:text-orange-600">
                      {BUSINESS_CONFIG.contact.email}
                    </a>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <Clock className="w-4 h-4 text-purple-500 shrink-0" />
                  <div>
                    <strong>Working Hours:</strong> {BUSINESS_CONFIG.contact.workingHours}
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
              <a
                href={`tel:${BUSINESS_CONFIG.contact.primaryPhone.replace(/\s+/g, '')}`}
                className="bg-gradient-to-b from-orange-400 to-orange-600 hover:from-orange-400 hover:to-orange-500 text-white font-bold text-xs px-4 py-2 rounded-xl shadow-[0_8px_18px_-6px_rgba(249,115,22,0.55)] transition-all"
              >
                Call Ayodhya Campus
              </a>
              <span className="text-xs text-slate-400 font-bold">Ayodhya, Uttar Pradesh</span>
            </div>
          </div>

          {/* EMBEDDED GOOGLE MAP & INSTANT WHATSAPP CTA */}
          <div className="bg-white rounded-[22px] border border-slate-200/90 overflow-hidden shadow-[0_18px_40px_-20px_rgba(15,23,42,0.25)]">
            <div className="p-4 bg-slate-900 text-white flex flex-col sm:flex-row items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm font-heading">
                  Interactive Campus Navigation &amp; Location
                </h3>
                <p className="text-xs text-slate-400">
                  Near Saket College Petrol Pump, Ayodhya, Uttar Pradesh – 224123, India
                </p>
              </div>
              <a
                href="https://wa.me/917238829360?text=Hello%20CodeGurru%2C%20I%20want%20to%20visit%20your%20campus"
                target="_blank"
                rel="noreferrer"
                className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-xs px-4 py-2 rounded-xl shrink-0 transition-all flex items-center gap-1.5"
              >
                <span>WhatsApp Location</span>
              </a>
            </div>
            
            <div className="w-full h-72 sm:h-80 bg-slate-100">
              <iframe
                title="CodeGurru Ayodhya Campus Location Map"
                src="https://maps.google.com/maps?q=26.7922,82.1998&hl=en&z=16&output=embed"
                className="w-full h-full border-0"
                allowFullScreen=""
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          </div>

        </div>

      </div>
    </>
  );
}
