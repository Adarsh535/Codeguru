import '../index.css';
import { Inter, Plus_Jakarta_Sans, Mukta, Bricolage_Grotesque, Tiro_Devanagari_Hindi } from 'next/font/google';
import Script from 'next/script';
import '../models/apiClient';
import ClientShell from './ClientShell';
import ClickSound from '../views/components/ClickSound';
import ScrollReveal from '../views/components/ScrollReveal';
import CustomCursor from '../views/components/CustomCursor';
import ListenButton from '../views/components/ListenButton';
import MetaPixelTracker from '../views/components/MetaPixelTracker';
import { BUSINESS_CONFIG } from '../config/business';
import { getSiteSettings, applySeo, analyticsId, announcementOf } from '../utils/siteSettings';

// Self-hosted by next/font: no request to Google at runtime and no layout shift on load
const inter = Inter({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-inter', display: 'swap' });
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-jakarta', display: 'swap' });
const mukta = Mukta({ subsets: ['devanagari', 'latin'], weight: ['400', '500', '600'], variable: '--font-mukta', display: 'swap' });
// Display faces for h1/h2 only: the cinematic headline look
const bricolage = Bricolage_Grotesque({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-display', display: 'swap' });
const tiro = Tiro_Devanagari_Hindi({ subsets: ['devanagari'], weight: '400', variable: '--font-display-hi', display: 'swap' });

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#ffffff',
};

// Defaults; the admin panel's SEO screen can override parts of this (see utils/siteSettings.js)
const BASE_METADATA = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://codegurru.in'),
  title: {
    default: 'CodeGurru | IT Training, Software Development & Laptop Repair',
    template: '%s | CodeGurru',
  },
  description:
    'Code Gurru (UKVK Services Technologies Private Limited) is Uttar Pradesh’s premier IT ecosystem founded by Kishan Pandey. Offering 100% placement IT bootcamps (MERN, Python AI, Java, C++ DSA), custom software engineering & same-day laptop repair in Ayodhya & Lucknow.',
  applicationName: 'CodeGurru',
  category: 'Education & Technology',
  classification: 'IT Training Institute, Software Development, Laptop Repair',
  keywords: [
    'CodeGurru',
    'Code Gurru',
    'CodeGuru',
    'CodeGuru Web',
    'CodeGurru Ayodhya',
    'CodeGurru Lucknow',
    'CodeGuru Ayodhya',
    'CodeGuru Lucknow',
    'UKVK Services Technologies Private Limited',
    'Kishan Pandey CodeGurru',
    'Kishan Pandey',
    'Best IT Training Institute Lucknow',
    'Best IT Training Institute Ayodhya',
    'Coding Classes in Ayodhya',
    'Computer Institute Ayodhya',
    'Full Stack Web Development Course Ayodhya',
    'MERN Stack Coaching Lucknow',
    'Python AI Machine Learning Course Uttar Pradesh',
    'Java Spring Boot Training UP',
    'C++ DSA Coding Ayodhya',
    'Laptop Repair in Lucknow',
    'Laptop Repair in Ayodhya',
    'Computer Repair Near Me Ayodhya',
    'Motherboard Repair Ayodhya',
    'Software Development Company in Lucknow',
    'Software Development Company in Ayodhya',
    'IT Job Placement Guarantee UP',
    'CodeGurru Placement Academy',
  ],
  authors: [{ name: 'Code Gurru (UKVK Services Technologies Private Limited)', url: 'https://codegurru.in' }],
  creator: 'Kishan Pandey, Founder & CEO CodeGurru',
  publisher: 'UKVK Services Technologies Private Limited',
  formatDetection: {
    email: true,
    address: true,
    telephone: true,
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/logo-icon.png', sizes: '192x192', type: 'image/png' },
      { url: '/logo.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/logo-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
  robots: {
    index: true,
    follow: true,
    nocache: false,
    googleBot: {
      index: true,
      follow: true,
      noimageindex: false,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  openGraph: {
    title: 'CodeGurru | Best IT Training, Software Development & Laptop Repair',
    description:
      'Code Gurru (UKVK Services Technologies Private Limited) delivers job-oriented IT bootcamps (MERN, Python AI, Java), bespoke software development, and rapid computer/laptop repair across Uttar Pradesh.',
    url: 'https://codegurru.in',
    siteName: 'Code Gurru (UKVK Services Technologies Private Limited)',
    images: [
      {
        url: '/logo.png',
        width: 800,
        height: 600,
        alt: 'CodeGurru - IT Training, Software Development & Computer Repair',
      },
    ],
    locale: 'en_IN',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'CodeGurru | IT Training, Software Development & Laptop Repair',
    description:
      'Learn Coding, Full Stack MERN, Java, and Python with Guaranteed Placement Support at Code Gurru (UKVK Services Technologies Private Limited).',
    images: ['/logo.png'],
    creator: '@CodeGurru',
  },
  alternates: {
    canonical: 'https://codegurru.in',
  },
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
    yandex: process.env.NEXT_PUBLIC_YANDEX_VERIFICATION || undefined,
    bing: process.env.NEXT_PUBLIC_BING_VERIFICATION || undefined,
  },
};

export async function generateMetadata() {
  const settings = await getSiteSettings();
  return applySeo(BASE_METADATA, settings.seo);
}

export default async function RootLayout({ children }) {
  const settings = await getSiteSettings();
  const gaId = analyticsId(settings.seo);
  const announcement = announcementOf(settings);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': 'https://codegurru.in/#organization',
        name: 'CodeGurru',
        legalName: 'UKVK Services Technologies Private Limited',
        alternateName: [...BUSINESS_CONFIG.alternateNames, 'कोड गुरु', 'कोडगुरु'],
        url: 'https://codegurru.in',
        email: 'info@codegurru.in',
        telephone: '+91-7238829360',
        vatID: '09AADCU6772D1Z4',
        identifier: [
          { '@type': 'PropertyValue', propertyID: 'CIN', value: 'U82990UP2024PTC210641' },
          { '@type': 'PropertyValue', propertyID: 'GSTIN', value: '09AADCU6772D1Z4' },
        ],
        logo: BUSINESS_CONFIG.urls.logo,
        founder: {
          '@type': 'Person',
          name: 'Kishan Pandey',
        },
        address: {
          '@type': 'PostalAddress',
          streetAddress: '2/4/119, Murai Tola',
          addressLocality: 'Faizabad',
          addressRegion: 'Uttar Pradesh',
          postalCode: '224001',
          addressCountry: 'IN',
        },
        contactPoint: [
          {
            '@type': 'ContactPoint',
            telephone: '+91-7238829360',
            contactType: 'customer support',
            areaServed: 'IN',
            availableLanguage: ['en', 'hi'],
          },
        ],
        sameAs: [
          BUSINESS_CONFIG.socialLinks.facebook,
          BUSINESS_CONFIG.socialLinks.instagram,
          BUSINESS_CONFIG.socialLinks.linkedin,
          BUSINESS_CONFIG.socialLinks.youtube,
        ],
      },
      {
        '@type': 'EducationalOrganization',
        '@id': 'https://codegurru.in/#ayodhya-campus',
        name: `${BUSINESS_CONFIG.brandName} - Ayodhya Campus`,
        parentOrganization: { '@id': 'https://codegurru.in/#organization' },
        url: BUSINESS_CONFIG.urls.siteUrl,
        telephone: BUSINESS_CONFIG.contact.primaryPhone,
        priceRange: '₹₹',
        address: {
          '@type': 'PostalAddress',
          streetAddress: BUSINESS_CONFIG.branches[0].streetAddress,
          addressLocality: BUSINESS_CONFIG.branches[0].city,
          addressRegion: BUSINESS_CONFIG.branches[0].state,
          postalCode: BUSINESS_CONFIG.branches[0].postalCode || '224123',
          addressCountry: BUSINESS_CONFIG.branches[0].country,
        },
        geo: {
          '@type': 'GeoCoordinates',
          latitude: BUSINESS_CONFIG.branches[0].geo.latitude,
          longitude: BUSINESS_CONFIG.branches[0].geo.longitude,
        },
        openingHoursSpecification: [
          {
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
            opens: '10:00',
            closes: '19:00',
          },
        ],
      },
      {
        '@type': 'LocalBusiness',
        '@id': 'https://codegurru.in/#localbusiness',
        name: `${BUSINESS_CONFIG.brandName} - IT Training, Development & Computer Repair`,
        parentOrganization: { '@id': 'https://codegurru.in/#organization' },
        url: BUSINESS_CONFIG.urls.siteUrl,
        telephone: BUSINESS_CONFIG.contact.primaryPhone,
        priceRange: '₹₹',
        address: {
          '@type': 'PostalAddress',
          streetAddress: BUSINESS_CONFIG.branches[0].streetAddress,
          addressLocality: BUSINESS_CONFIG.branches[0].city,
          addressRegion: BUSINESS_CONFIG.branches[0].state,
          postalCode: BUSINESS_CONFIG.branches[0].postalCode || '224123',
          addressCountry: BUSINESS_CONFIG.branches[0].country,
        },
        geo: {
          '@type': 'GeoCoordinates',
          latitude: BUSINESS_CONFIG.branches[0].geo.latitude,
          longitude: BUSINESS_CONFIG.branches[0].geo.longitude,
        },
        openingHoursSpecification: [
          {
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
            opens: '10:00',
            closes: '19:00',
          },
        ],
      },
      {
        '@type': 'WebSite',
        '@id': 'https://codegurru.in/#website',
        url: BUSINESS_CONFIG.urls.siteUrl,
        name: BUSINESS_CONFIG.brandName,
        alternateName: ['Code Gurru', 'कोड गुरु'],
        potentialAction: {
          '@type': 'SearchAction',
          target: `${BUSINESS_CONFIG.urls.siteUrl}/courses?search={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'ItemList',
        '@id': 'https://codegurru.in/#sitelinks',
        name: 'CodeGurru Key Services & Navigation',
        itemListElement: [
          {
            '@type': 'SiteNavigationElement',
            position: 1,
            name: 'Home',
            description: 'CodeGurru Home - Best IT Training, Software Development & Laptop Repair',
            url: 'https://codegurru.in',
          },
          {
            '@type': 'SiteNavigationElement',
            position: 2,
            name: 'Courses',
            description: 'Job-oriented IT bootcamps: MERN Stack, Python AI, Java, C++ & DSA',
            url: 'https://codegurru.in/courses',
          },
          {
            '@type': 'SiteNavigationElement',
            position: 3,
            name: 'Services',
            description: 'Custom Web & App Development, Billing ERP & Doorstep Laptop Repair',
            url: 'https://codegurru.in/services',
          },
          {
            '@type': 'SiteNavigationElement',
            position: 4,
            name: 'Placements',
            description: '100% Placement Support, Hiring Partners & Student Salary Packages',
            url: 'https://codegurru.in/placements',
          },
          {
            '@type': 'SiteNavigationElement',
            position: 5,
            name: 'About CodeGurru',
            description: 'Founded by Kishan Pandey under UKVK Services Technologies Private Limited in Uttar Pradesh',
            url: 'https://codegurru.in/about',
          },
          {
            '@type': 'SiteNavigationElement',
            position: 6,
            name: 'Contact & Helplines',
            description: 'Campus address Near Saket College Petrol Pump, Ayodhya & Call Desks',
            url: 'https://codegurru.in/contact',
          },
          {
            '@type': 'SiteNavigationElement',
            position: 7,
            name: 'FAQs',
            description: 'Frequently asked questions regarding courses, fees, admissions and repair',
            url: 'https://codegurru.in/faq',
          },
        ],
      },
    ],
  };

  return (
    <html lang="en-IN" className={`scroll-smooth ${inter.variable} ${jakarta.variable} ${mukta.variable} ${bricolage.variable} ${tiro.variable}`} suppressHydrationWarning>
      <head>
        <meta
          httpEquiv="Content-Security-Policy"
          content="default-src * 'unsafe-inline' 'unsafe-eval' data: blob:; script-src * 'unsafe-inline' 'unsafe-eval' data: blob: https://connect.facebook.net; connect-src * data: blob: https://www.facebook.com https://connect.facebook.net; img-src * data: blob: https://www.facebook.com; style-src * 'unsafe-inline';"
        />
        {/* Meta Facebook Domain Verification */}
        <meta name="facebook-domain-verification" content="ekufclhd2i3xq8nkmtv9cmv6ves06v" />

        {/* Geo Meta Tags for Google Local Search & Maps */}
        <meta name="geo.region" content="IN-UP" />
        <meta name="geo.placename" content="Ayodhya, Uttar Pradesh" />
        <meta name="geo.position" content="26.7922;82.1998" />
        <meta name="ICBM" content="26.7922, 82.1998" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className="font-sans bg-slate-50 text-slate-900 antialiased selection:bg-orange-200 selection:text-slate-900" suppressHydrationWarning>
        <Script id="meta-pixel" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init','1714785126644838');fbq('track','PageView');`}
        </Script>
        <noscript>
          <img
            height="1"
            width="1"
            style={{ display: 'none' }}
            alt=""
            src="https://www.facebook.com/tr?id=1714785126644838&ev=PageView&noscript=1"
          />
        </noscript>
        {gaId && (
          <>
            <Script src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} strategy="afterInteractive" />
            <Script id="ga4" strategy="afterInteractive">
              {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');`}
            </Script>
          </>
        )}
        <MetaPixelTracker />
        <ClientShell announcement={announcement}>{children}</ClientShell>
        <ClickSound />
        <ScrollReveal />
        <CustomCursor />
        <ListenButton />
      </body>
    </html>
  );
}
