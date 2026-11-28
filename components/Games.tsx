'use client';
import { useEffect, useState } from 'react';
import quiz from '@/content/quiz.json';
import brands from '@/content/brands.json';
import guess from '@/content/guess.json';
import { bumpStreak, dayNum, pick, seeded } from '@/lib/store';

type Q = { q: string; a: 'fact' | 'fluff'; fact: string; src: string };
type B = { name: string; c: string[] };
type G = { q: string; a: number; min: number; max: number; unit: string; step?: number; src: string; note: string };

export default function Games() {
  const [seed, setSeed] = useState<number | null>(null);
  useEffect(() => setSeed(dayNum()), []);   // pick today's rounds in the browser, so every visitor gets the same set
  if (seed == null) return null;
  return (
    <section className="page on">
      <div className="shead">
        <h1>Play</h1>
        <p className="lede" style={{ margin: 0 }}>Three quick games. New rounds every day. Keep your streak alive.</p>
      </div>
      <div className="games">
        <FactOrFluff seed={seed} />
        <ColourCode seed={seed + 99} />
        <GuessNumber seed={seed + 7} />
      </div>
    </section>
  );
}

function Countdown() {
  const [t, setT] = useState('');
  useEffect(() => {
    const tick = () => { const now = new Date(), mid = new Date(now); mid.setHours(24, 0, 0, 0); const s = Math.floor((+mid - +now) / 1000); setT(`New rounds in ${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m`); };
    tick(); const id = setInterval(tick, 30000); return () => clearInterval(id);
  }, []);
  return <div className="countdown">{t}</div>;
}

/* ---------- Fact or Fluff ---------- */
function FactOrFluff({ seed }: { seed: number }) {
  const [set] = useState(() => pick(quiz as Q[], 5, seed));
  const [i, setI] = useState(0);
  const [res, setRes] = useState<boolean[]>([]);
  const [copied, setCopied] = useState(false);
  const answered = res.length > i;
  useEffect(() => { if (i >= 5) bumpStreak(); }, [i]);
  if (i >= 5) {
    const sc = res.filter(Boolean).length;
    const share = 'No Fluff · Fact or Fluff\n' + res.map(x => x ? '🟩' : '🟥').join('') + ` ${sc}/5`;
    return (
      <div className="game"><h2>Fact or Fluff?</h2><p className="sub">Today&apos;s five, done.</p>
        <div className="final"><div className="big">{sc}/5</div><div>{['Fluff magnet.', 'Easily fooled.', 'Getting there.', 'Sharp eye.', 'Nearly bulletproof.', 'Fluff-proof.'][sc]}</div>
          <div className="grid5">{res.map((x, k) => <i key={k} style={{ background: x ? '#1f7a4a' : '#e4362b' }} />)}</div>
          <div className="row" style={{ justifyContent: 'center' }}><button className="cta" onClick={() => navigator.clipboard?.writeText(share).then(() => setCopied(true)).catch(() => {})}>{copied ? 'Copied!' : 'Copy my result'}</button></div>
          <Countdown /></div></div>
    );
  }
  const item = set[i];
  return (
    <div className="game"><h2>Fact or Fluff?</h2><p className="sub">5 marketing claims a day. Call them.</p>
      <div className="dots">{[0, 1, 2, 3, 4].map(k => <i key={k} className={k < res.length ? (res[k] ? 'ok' : 'no') : k === i ? 'now' : ''} />)}</div>
      <div className="stmt">{item.q}{answered && <span className="stamp" style={{ color: item.a === 'fact' ? '#1f7a4a' : '#e4362b' }}>{item.a}</span>}</div>
      <div className="answers">
        {(['fact', 'fluff'] as const).map(a => <button key={a} className={`ans ${a === 'fact' ? 'f1' : 'f2'}`} disabled={answered} onClick={() => setRes([...res, a === item.a])}>{a}</button>)}
      </div>
      <div className="reveal">{answered && <><b>{res[i] ? 'Right!' : 'Not quite.'}</b> {item.fact}<div className="src">{item.src}</div></>}</div>
      {answered && <button className="cta next" onClick={() => setI(i + 1)}>{i === 4 ? 'See my score' : 'Next claim'}</button>}
    </div>
  );
}

/* ---------- Colour Code ---------- */
function ColourCode({ seed }: { seed: number }) {
  const [set] = useState(() => pick(brands as B[], 5, seed).map((b, k) => {
    const r = seeded(seed * 7 + k);
    const others = (brands as B[]).filter(x => x !== b).sort(() => r() - 0.5).slice(0, 3).map(x => x.name);
    return { ...b, opts: [b.name, ...others].sort(() => r() - 0.5) };
  }));
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  if (i >= 5) return (
    <div className="game"><h2>Colour Code</h2><p className="sub">Name the brand from its colours alone.</p>
      <div className="final"><div className="big">{score}/5</div><div>{score >= 4 ? 'Brand brain.' : score >= 2 ? 'Decent eye.' : 'Colour-blind to brands?'}</div>
        <p style={{ fontSize: 15, color: 'var(--muted)', maxWidth: '36ch', margin: '12px auto' }}>Colours you can name a brand from are what researchers call distinctive assets.</p><Countdown /></div></div>
  );
  const b = set[i];
  return (
    <div className="game"><h2>Colour Code</h2><p className="sub">Name the brand from its colours alone. Round {i + 1} of 5 · Score {score}</p>
      <div className="swatchbig">{b.c.map((c, k) => <div key={k} style={{ background: c }} />)}</div>
      <div className="opts">{b.opts.map(o => (
        <button key={o} className={`opt ${chosen && o === b.name ? 'right' : chosen === o ? 'wrong' : ''}`} disabled={!!chosen}
          onClick={() => { setChosen(o); if (o === b.name) setScore(score + 1); }}>{o}</button>))}</div>
      <div className="reveal">{chosen && <><b>{chosen === b.name ? 'Got it.' : 'Nope.'}</b> That&apos;s {b.name}.</>}</div>
      {chosen && <button className="cta next" onClick={() => { setChosen(null); setI(i + 1); }}>{i === 4 ? 'See my score' : 'Next brand'}</button>}
    </div>
  );
}

/* ---------- Guess the Number ---------- */
const fmt = (v: number, u: string) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-IN') : String(+v)) + u;
function GuessNumber({ seed }: { seed: number }) {
  const [set] = useState(() => pick(guess as G[], 3, seed));
  const [i, setI] = useState(0);
  const [pts, setPts] = useState(0);
  const [val, setVal] = useState<number | null>(null);
  const [locked, setLocked] = useState<number | null>(null);
  if (i >= 3) return (
    <div className="game"><h2>Guess the Number</h2><p className="sub">Real numbers from new research.</p>
      <div className="final"><div className="big">{pts}<span style={{ fontSize: 28 }}>/300</span></div><div>{pts >= 240 ? 'Data whisperer.' : pts >= 150 ? 'Good instincts.' : 'The numbers surprised you.'}</div><Countdown /></div></div>
  );
  const it = set[i], step = it.step || 1, mid = Math.round((it.min + it.max) / 2 / step) * step, g = val ?? mid;
  const pos = (v: number) => ((v - it.min) / (it.max - it.min) * 100).toFixed(1) + '%';
  const score = locked == null ? 0 : Math.max(0, Math.round(100 - Math.abs(locked - it.a) / (it.max - it.min) * 250));
  return (
    <div className="game"><h2>Guess the Number</h2><p className="sub">Slide to your guess. Closer = more points. Round {i + 1} of 3 · {pts} pts</p>
      <div className="stmt" style={{ minHeight: 0 }}>{it.q}</div>
      {locked == null ? <>
        <div className="slider"><div className="guessval">{fmt(g, it.unit)}</div>
          <input type="range" min={it.min} max={it.max} step={step} value={g} aria-label="Your guess" onChange={e => setVal(+e.target.value)} /></div>
        <button className="cta next" onClick={() => { setLocked(g); setPts(pts + Math.max(0, Math.round(100 - Math.abs(g - it.a) / (it.max - it.min) * 250))); }}>Lock it in</button>
      </> : <>
        <div className="scale">
          <i style={{ left: pos(locked), background: 'var(--black)' }} /><span style={{ left: pos(locked) }}>You: {fmt(locked, it.unit)}</span>
          <i style={{ left: pos(it.a), background: 'var(--red)', top: -18, height: 26 }} /><span style={{ left: pos(it.a), top: -38, color: 'var(--red)' }}>Real: {fmt(it.a, it.unit)}</span>
        </div>
        <div className="reveal"><b>{score >= 90 ? 'Bullseye!' : score >= 60 ? 'Close.' : score > 0 ? 'Off a bit.' : 'Way off.'} +{score}</b> {it.note}<div className="src">{it.src}</div></div>
        <button className="cta next" onClick={() => { setLocked(null); setVal(null); setI(i + 1); }}>{i === 2 ? 'See my score' : 'Next number'}</button>
      </>}
    </div>
  );
}
