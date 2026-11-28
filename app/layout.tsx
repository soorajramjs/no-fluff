import type { Metadata, Viewport } from 'next';
import { Libre_Franklin, Shrikhand } from 'next/font/google';
import Header from '@/components/Header';
import './globals.css';

const sans = Libre_Franklin({ subsets: ['latin'], weight: ['400', '600', '800', '900'], style: ['normal', 'italic'], variable: '--font-sans' });
const script = Shrikhand({ subsets: ['latin'], weight: '400', variable: '--font-script' });

export const metadata: Metadata = {
  title: 'No Fluff: what\'s really in this post?',
  description: 'Paste a LinkedIn post or article. No Fluff reads the label, checks every claim against published research, and gives you the facts. By Sooraj Ram.',
  authors: [{ name: 'Sooraj Ram' }],
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${script.variable}`}>
      <body data-theme="mint">
        <div className="wrap">
          <Header />
          {children}
          <footer className="foot2"><b>No Fluff</b> · By Sooraj Ram · Claims checked against research indexed by <a href="https://openalex.org" target="_blank" rel="noopener noreferrer">OpenAlex</a></footer>
        </div>
      </body>
    </html>
  );
}
