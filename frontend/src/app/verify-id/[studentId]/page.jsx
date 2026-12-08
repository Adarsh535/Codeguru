import { Suspense } from 'react';
import VerifyIdClient from './VerifyIdClient';

// The QR printed on every student ID card: /verify-id/<studentId>?k=<key>
export const metadata = {
  title: { absolute: 'Verify Student ID Card | Code Guru' },
  description: 'Check whether a Code Guru student ID card is genuine.',
  robots: { index: false, follow: false }
};

export default async function VerifyIdPage({ params }) {
  const { studentId } = await params;
  let id = '';
  try {
    id = decodeURIComponent(String(studentId || '')).toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
  } catch {
    id = '';
  }
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F4F5FA]" />}>
      <VerifyIdClient studentId={id} />
    </Suspense>
  );
}
