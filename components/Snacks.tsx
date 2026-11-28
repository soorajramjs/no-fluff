'use client';
import { useEffect, useMemo, useState } from 'react';
import snacks from '@/content/snacks.json';
import { dayNum } from '@/lib/store';

type Snack = { tag: string; big: string; head: string; body: string; src: string; date: string; link: string; title: string };
const S = snacks as Snack[];

export default function Snacks() {
  const [today, setToday] = useState(0);
  const [cur, setCur] = useState(0);
  const [filter, setFilter] = useState('All');
  useEffect(() => { const t = dayNum() % S.length; setToday(t); setCur(t); }, []);
  const tags = useMemo(() => ['All', ...Array.from(new Set(S.map(s => s.tag)))], []);
  const s = S[cur];
  const go = (i: number) => setCur((i + S.length) % S.length);
  return (
    <section className="page on">
      <div className="shead">
        <h1>Fact <em style={{ color: 'var(--red)' }}>Snacks</em></h1>
        <p className="lede" style={{ margin: 0 }}>Bite-sized findings from brand-new research. {S.length} so far, new ones every week.</p>
      </div>
      {s && (
        <div className="today" id="today">
          <div className="big"><span className="lab">{cur === today ? "Today's snack" : 'Snack'} · #{cur + 1}</span><span className="n">{s.big}</span><span className="lab">{s.tag}</span></div>
          <div className="txt">
            <div className="h">{s.head}</div>
            {s.body && <div>{s.body}</div>}
            <div className="meta">{s.src} · {s.date} · <a href={s.link} target="_blank" rel="noopener noreferrer">Read the paper</a></div>
            <div className="nav"><button className="pillbtn" onClick={() => go(cur - 1)}>← Previous</button><button className="pillbtn" onClick={() => go(cur + 1)}>Next snack →</button></div>
          </div>
        </div>
      )}
      <div className="chips">
        {tags.map(t => <button key={t} className="chip" aria-pressed={t === filter} onClick={() => setFilter(t)}>{t}</button>)}
      </div>
      <div className="packs">
        {S.map((x, i) => [x, i] as const).filter(([x]) => filter === 'All' || x.tag === filter).map(([x, i]) => (
          <button key={i} className="pack" onClick={() => { setCur(i); document.getElementById('today')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}>
            <div className={`band t-${x.tag}`}><span>{x.tag}</span><span>#{i + 1}</span></div>
            <div className="n">{x.big}</div>
            <div className="h">{x.head}</div>
          </button>
        ))}
      </div>
    </section>
  );
}
