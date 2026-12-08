import StudentChatPage from '../../views/pages/StudentChatPage';

export const metadata = {
  title: { absolute: 'Chat with Mentor | Code Guru' },
  description: 'Message the Code Guru team about your batch, classes, fees or doubts.',
  robots: {
    index: false,
    follow: false,
  },
  alternates: {
    canonical: 'https://codegurru.in/chat',
  },
};

export default function StudentChatRoute() {
  return (
    <div className="w-full bg-slate-50 min-h-screen">
      <StudentChatPage />
    </div>
  );
}
