'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Sentence } from '@/lib/engine';
import { GRADES } from '@/lib/score';
import { seeded } from '@/lib/store';

type Props = { sentences: Sentence[] | null; score: number | null; grade: number; tone: string; runKey: string };

export default function Polygraph({ sentences, score, grade, tone, runKey }: Props) {
  const pathRef = useRef<SVGPathElement>(null);
  const [shown, setShown] = useState<number | null>(null);
  const [lit, setLit] = useState(false);

  const { d, labels } = useMemo(() => {
    if (!sentences) {
      const r = seeded(7); let d = 'M0 165';
      for (let x = 10; x <= 1000; x += 10) d += ` L${x} ${(165 + (r() - 0.5) * 8).toFixed(1)}`;
      return { d, labels: [] as { x: number; y: number; n: number; good: boolean; i: number; w: number; x0: number; s: string }[] };
    }
    const S = sentences, w = 1000 / Math.max(S.length, 1), rnd = seeded(S.length * 31 + 3);
    let d = 'M0 165'; const labels: { x: number; y: number; n: number; good: boolean; i: number; w: number; x0: number; s: string }[] = [];
    S.forEach((x, i) => {
      const x0 = i * w, peak = x.bad > 0 ? Math.min(30 + x.bad * 13, 130) : 0, dip = x.good > 0 && !x.bad ? Math.min(x.good * 3, 28) : 0;
      for (let k = 1; k <= 14; k++) {
        const t = k / 14, env = Math.sin(Math.PI * t), j = (rnd() - 0.5) * (peak ? 18 * env + 4 : 5);
        const Y = 165 - peak * Math.pow(env, 1.6) * (k % 2 ? 1 : 0.55) + dip * env + j;
        d += ` L${(x0 + t * w).toFixed(1)} ${Math.max(8, Math.min(212, Y)).toFixed(1)}`;
      }
      labels.push({ x: x0 + w / 2, y: peak ? Math.max(34, 165 - peak - 6) : 125, n: x.note?.n || 0, good: x.note?.tone === 'good', i, w, x0, s: x.s });
    });
    return { d, labels };
  }, [sentences]);

  // draw the trace and run the readout up to the score (once per run, and once more when the evidence lands)
  const scoreRef = useRef(score); scoreRef.current = score;
  useEffect(() => {
    const score = scoreRef.current;
    const p = pathRef.current; if (!p || !sentences) return;
    const len = p.getTotalLength();
    p.style.transition = 'none'; p.style.strokeDasharray = `${len}`; p.style.strokeDashoffset = `${len}`;
    p.getBoundingClientRect();
    p.style.transition = 'stroke-dashoffset 2.2s linear'; p.style.strokeDashoffset = '0';
    setLit(false);
    const t0 = performance.now(); let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / 2200);
      setShown(score == null ? null : Math.round(score * k));
      if (k < 1) raf = requestAnimationFrame(tick); else setLit(true);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [runKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const jump = (i: number) => {
    const el = document.getElementById('s-' + i); if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  };

  return (
    <div className="poly" aria-label="Polygraph">
      <div className="ph"><span>Fluff Polygraph</span>
        <span className="lamps">
          <span className={`lamp green ${lit && tone === 'good' ? 'on' : ''}`}><i />Truthful</span>
          <span className={`lamp ${lit && tone === 'bad' ? 'on' : ''}`}><i />Deceptive</span>
        </span>
      </div>
      <div className={`tape ${sentences ? '' : 'idle'}`}>
        <svg viewBox="0 0 1000 220" preserveAspectRatio="none" aria-hidden="true">
          <path id="trace" ref={pathRef} d={d} />
          <g>
            {labels.map(l => (
              <g key={l.i}>
                {l.n > 0 && <text className={`sp ${l.good ? 'good' : ''}`} x={l.x.toFixed(1)} y={l.y} textAnchor="middle" onClick={() => jump(l.i)}>{l.n}</text>}
                <rect className="hit" x={l.x0} y={0} width={l.w} height={220} onClick={() => jump(l.i)}><title>{l.s}</title></rect>
              </g>
            ))}
          </g>
        </svg>
      </div>
      <div className="pf">
        <span className="readout">{shown == null ? '--' : shown + '%'}</span><span className="plab">Fluff<br />reading</span>
        <span className="spacer" />
        <span className="plab" style={{ textAlign: 'right' }}>Fluff<br />grade</span>
        <span className="grades">{GRADES.map((g, i) => <span key={g.g} className={`g ${i === grade ? 'on' : ''}`} style={{ background: g.color }}>{g.g}</span>)}</span>
      </div>
      <div className="ptip">Each stretch of the line is one sentence. A spike means fluff. Tap a number to jump to that claim.</div>
    </div>
  );
}
