import { Suspense } from 'react';
import VerifyCertificateClient from '../VerifyCertificateClient';

// The link printed on every certificate: https://codegurru.in/verify/<certNo>
export const metadata = {
  title: { absolute: 'Verify Certificate | Code Guru' },
  description: 'Check whether a Code Guru (CodeGurru) course certificate is genuine.',
  alternates: {
    canonical: 'https://codegurru.in/verify',
  },
  robots: {
    index: false,
    follow: true,
  },
};

export default async function VerifyCertificateByNumberPage({ params }) {
  const { certNo } = await params;
  let initialNo = '';
  try {
    initialNo = decodeURIComponent(String(certNo || '')).toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
  } catch {
    initialNo = '';
  }
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F4F5FA]" />}>
      <VerifyCertificateClient initialNo={initialNo} />
    </Suspense>
  );
}
