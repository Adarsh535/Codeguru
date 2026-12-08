import { Suspense } from 'react';
import VerifyCertificateClient from './VerifyCertificateClient';

export const metadata = {
  title: { absolute: 'Verify Certificate | Code Guru' },
  description:
    'Check whether a Code Guru (CodeGurru) course certificate is genuine. Enter the certificate number to see the student name, course, batch, branch, issue date and status.',
  alternates: {
    canonical: 'https://codegurru.in/verify',
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function VerifyCertificatePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F4F5FA]" />}>
      <VerifyCertificateClient />
    </Suspense>
  );
}
