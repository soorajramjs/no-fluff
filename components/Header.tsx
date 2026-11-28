'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { store, streakNow } from '@/lib/store';

const AISLES = [['/', 'Aisle 1', 'Check a post'], ['/snacks', 'Aisle 2', 'Fact Snacks'], ['/play', 'Aisle 3', 'Play'], ['/how', 'Aisle 4', 'How it works']];
const THEMES: [string, string][] = [['mint', '#cfe8d8'], ['lilac', '#d8cff2'], ['pink', '#f7c6d6'], ['tomato', '#ef6a52'], ['navy', '#1d2b4a']];

export default function Header() {
  const path = usePathname();
  const [theme, setTheme] = useState('mint');
  const [streak, setStreak] = useState(0);
  useEffect(() => {
    setTheme(store.get('theme', 'mint')); setStreak(streakNow());
    const on = () => setStreak(streakNow());
    window.addEventListener('bsf-streak', on); return () => window.removeEventListener('bsf-streak', on);
  }, []);
  useEffect(() => { document.body.dataset.theme = theme; store.set('theme', theme); }, [theme]);
  return (
    <div className="top">
      <div className="brandwrap"><Link className="brand" href="/">No Fluff</Link><span className="byline">By Sooraj Ram</span></div>
      <nav className="aisles">
        {AISLES.map(([href, small, label]) => (
          <Link key={href} className="aisle" href={href} aria-current={path === href ? 'page' : undefined}><small>{small}</small>{label}</Link>
        ))}
      </nav>
      <span className="spacer" />
      <span className="streak">Streak: {streak} day{streak === 1 ? '' : 's'}</span>
      <div className="swatches" aria-label="Background colour">
        <span>Colour</span>
        {THEMES.map(([t, c]) => <button key={t} style={{ background: c }} title={t} aria-pressed={theme === t} onClick={() => setTheme(t)} />)}
      </div>
    </div>
  );
}
