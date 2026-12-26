import type { Metadata, Viewport } from 'next';
import { Libre_Franklin, Shrikhand } from 'next/font/google';
import Header from '@/components/Header';
import './globals.css';

const sans = Libre_Franklin({ subsets: ['latin'], weight: ['400', '600', '800', '900'], style: ['normal', 'italic'], variable: '--font-sans' });
const script = Shrikhand({ subsets: ['latin'], weight: '400', variable: '--font-script' });

export const metadata: Metadata = {
  title: 'No Fluff: what\'s really in this post? · by Sooraj Ram',
  description: 'Paste a LinkedIn post or article. No Fluff reads the label, checks every claim against published research, and gives you the facts. By Sooraj Ram.',
  authors: [{ name: 'Sooraj Ram', url: 'https://github.com/soorajramjs' }],
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

// Tells search engines who made this and which profiles are the same person.
const MADE_BY = {"@context": "https://schema.org", "@type": "WebApplication", "name": "No Fluff", "author": {"@type": "Person", "name": "Sooraj Ram", "url": "https://github.com/soorajramjs", "sameAs": ["https://github.com/soorajramjs", "https://www.linkedin.com/in/sooraj-ram-4a206a162", "https://medium.com/@nytt_liv"]}};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${script.variable}`}>
      <body data-theme="mint"><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(MADE_BY) }} />
        <div className="wrap">
          <Header />
          {children}
          <footer className="foot2"><b>No Fluff</b> · By <a href="https://github.com/soorajramjs" target="_blank" rel="me noopener">Sooraj Ram</a> · <a href="https://www.linkedin.com/in/sooraj-ram-4a206a162" target="_blank" rel="me noopener">LinkedIn</a> · <a href="https://medium.com/@nytt_liv" target="_blank" rel="me noopener">Medium</a> · Claims checked against research indexed by <a href="https://openalex.org" target="_blank" rel="noopener noreferrer">OpenAlex</a></footer>
        </div>
      </body>
    </html>
  );
}
