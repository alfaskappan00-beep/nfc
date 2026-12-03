import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Chick Buck | Branch reviews',
  description: 'Chick Buck branch reviews and performance dashboard.',
  icons: { icon: '/chick-buck-app-icon.png', shortcut: '/chick-buck-app-icon.png', apple: '/chick-buck-app-icon.png' }
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}<footer className="developer-credit">Developed by <strong>DeRpot</strong></footer></body></html>;
}
