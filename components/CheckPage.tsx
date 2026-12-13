'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { analyse, SAMPLES, SAMPLE_NAMES, type Analysis } from '@/lib/engine';
import { pickClaims, aiClaims, checkClaim, VERDICTS, type Claim, type Result, type Paper } from '@/lib/evidence';
import { summarize, postSays, theTruth, GRADES, FLUFFY, isResult, type EvMap } from '@/lib/score';
import Polygraph from './Polygraph';

type Run = { id: number; r: Analysis; claims: Claim[]; isExample: boolean; src?: { url: string; title: string } };
const pct = (v: number, per: number) => Math.round(v / per * 100);

export default function CheckPage() {
  const [mode, setMode] = useState<'link' | 'text'>('link');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<{ t: string; err?: boolean }>({ t: '' });
  const [run, setRun] = useState<Run | null>(null);
  const [ev, setEv] = useState<EvMap>({});
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState('');
  const runId = useRef(0);

  async function start(t: string, isExample = false, src?: Run['src']) {
    const id = ++runId.current;
    const r = analyse(t);
    setPending(true); setStatus('Finding the claims worth checking…');
    const claims = (await aiClaims(r)) ?? pickClaims(r); // AI reader if the switchboard is set up, else the rules
    if (id !== runId.current) return;
    setRun({ id, r, claims, isExample, src }); setEv({}); setPending(claims.length > 0); setStatus('');
    for (const c of claims) {
      if (id !== runId.current) return;
      let res: Result | { error: string };
      try { res = await checkClaim(c, s => { if (id === runId.current) setStatus(s); }); }
      catch (e: any) { res = { error: e?.code === 'limit' ? 'The free daily research-search limit for your network is used up. Try again tomorrow.' : 'Could not reach the research database just now. Try again in a moment.' }; }
      if (id !== runId.current) return;
      setEv(prev => ({ ...prev, [c.i]: res }));
    }
    if (id === runId.current) { setPending(false); setStatus(''); }
  }
  useEffect(() => { start(SAMPLES[0], true); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const showResults = () => { if (window.innerWidth < 980) document.querySelector('.results')?.scrollIntoView({ behavior: 'smooth' }); };
  async function scan() {
    setMsg({ t: '' });
    if (mode === 'link') {
      const u = url.trim();
      if (!/^https?:\/\/\S+\.\S+/i.test(u)) { setMsg({ t: 'Paste a full link starting with https://', err: true }); return; }
      setMsg({ t: 'Opening the link…' });
      try {
        const res = await fetch('/api/fetch?url=' + encodeURIComponent(u));
        const d = await res.json();
        if (!res.ok || d.error) throw new Error(d.error || 'Could not open that link.');
        setMsg({ t: `Read ${d.text.split(/\s+/).length} words from ${d.source}.` });
        setText(d.text); start(d.text, false, { url: u, title: d.title }); showResults();
      } catch (e: any) { setMsg({ t: `${e.message} You can switch to "Paste the text".`, err: true }); }
      return;
    }
    if (text.trim().length < 20) { setMsg({ t: 'Paste at least a sentence or two.', err: true }); return; }
    start(text.trim()); showResults();
  }

  const S = useMemo(() => run ? summarize(run.r, ev, run.claims) : null, [run, ev]);

  return (
    <section className="page on">
      <div className="hero">
        <div>
          <h1>What&apos;s <em>really</em> in this post?</h1>
          <p className="lede">Paste a LinkedIn post, an article link or any marketing claim. We read the label, check every claim against published research, and give you the facts. <a className="howlink" href="/how">How it works →</a></p>
        </div>
        <div className="form">
          <div className="tabs" role="tablist">
            <button role="tab" className="tab" aria-selected={mode === 'link'} onClick={() => setMode('link')}>Paste a link</button>
            <button role="tab" className="tab" aria-selected={mode === 'text'} onClick={() => setMode('text')}>Paste the text</button>
          </div>
          {mode === 'link' ? (
            <div>
              <input id="url" type="url" value={url} onChange={e => setUrl(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') scan(); }}
                placeholder="https://www.linkedin.com/posts/…  or any article link" autoComplete="off" />
              <div className="hint">Works with public LinkedIn posts and articles, blogs and news. If a page needs a login, paste the text instead.</div>
            </div>
          ) : (
            <textarea id="post" value={text} onChange={e => setText(e.target.value)} placeholder="Paste the post or article text…" />
          )}
          <div className="row">
            <span className="try">Or try:</span>
            {SAMPLES.map((s, i) => <button key={i} className="pillbtn" onClick={() => { setMsg({ t: '' }); setText(s); start(s); showResults(); }}>{SAMPLE_NAMES[i]}</button>)}
            <button className="cta" onClick={scan}>Read the label</button>
          </div>
          <div className={`msg ${msg.err ? 'err' : ''}`}>{msg.t}</div>
        </div>
      </div>

      {run && S && (
        <>
          <div className="results">
            <div className="leftcol">
              {run.isExample && <span className="ex">Example: a typical guru post</span>}
              {run.src && <div className="srcline">Checking: <a href={run.src.url} target="_blank" rel="noopener noreferrer">{run.src.title || run.src.url}</a></div>}
              <Polygraph sentences={S.sentences} score={S.score} grade={S.grade} tone={S.tone} runKey={`${run.id}-${pending}`} />
              <GradeBox S={S} pending={pending} />
            </div>
            {!S.opinionOnly && <div className="labelcol"><Label r={run.r} S={S} pending={pending} checked={run.claims.length} /></div>}
          </div>
          <Tldr run={run} ev={ev} pending={pending} />
          {run.claims.length > 0 && <Facts claims={run.claims} ev={ev} pending={pending} />}
          {run.claims.length > 0 && (
            <div className="block">
              <h3>Evidence check, claim by claim</h3>
              <p className="sub">For each claim we search 300M+ research papers, read the closest ones, and judge it. Every verdict shows its papers.</p>
              <div className="evstatus">{status && <><span className="dot" />{status}</>}</div>
              <div className="evs">{run.claims.map(c => <EvCard key={`${run.id}-${c.i}`} c={c} res={ev[c.i]} />)}</div>
              <p className="evnote">Judged automatically: a small open AI model reads each paper&apos;s summary and decides whether it backs the claim. It can be wrong, so the papers are always one tap away. Papers from <a href="https://openalex.org" target="_blank" rel="noopener noreferrer">OpenAlex</a>.</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function GradeBox({ S, pending }: { S: ReturnType<typeof summarize>; pending: boolean }) {
  if (S.opinionOnly) return (
    <div className="gradebox"><div className="now"><span className="big" style={{ background: '#777' }}>–</span>
      <div><b>No grade: opinion, not claims</b><span>This post shares a view, advice or a plan. It doesn&apos;t claim facts about how people or markets behave, so there is nothing to grade A–E.</span></div></div></div>
  );
  const G = GRADES[S.grade];
  return (
    <div className="gradebox">
      {G ? <div className="now"><span className="big" style={{ background: G.color }}>{G.g}</span>
        <div><b>{G.g} = {G.name}{pending ? ' (so far)' : ''}</b><span>{G.text} Fluff reading: {S.score}%.</span></div></div>
        : <div className="now"><div><b>Not enough to judge</b><span>Try a longer post.</span></div></div>}
      <div className="scale5">{GRADES.map((g, i) => <div key={g.g} className={i === S.grade ? 'on' : ''} style={{ borderColor: g.color }}><b>{g.g} · {g.name}</b>{g.text}</div>)}</div>
    </div>
  );
}

function Row({ name, note, val, dv, first }: { name: string; note: string; val: string | number; dv: number | null; first?: boolean }) {
  return (
    <div className={`l-row lrow ${first ? 'first' : ''}`}>
      <span><b>{name}</b> {val}<small>{note}</small></span>
      {dv != null && <span className={`pct ${dv > 100 ? 'over' : ''}`}>{dv}%</span>}
    </div>
  );
}
function Label({ r, S, pending, checked }: { r: Analysis; S: ReturnType<typeof summarize>; pending: boolean; checked: number }) {
  const T = S.T, words = r.text.trim().split(/\s+/).length;
  const uniq = (a: string[]) => [...new Set(a.map(s => s.toLowerCase().replace(/[?.,!]/g, '').trim()))];
  const ingredients = [...uniq(r.phrases.hype), ...uniq(r.phrases.weasel), ...uniq(r.phrases.number), ...uniq(r.phrases.anecdote)];
  return (
    <div className="label in">
      <h2>Fluff Facts</h2><div className="rule" />
      <div>Serving size: 1 post ({words} words)</div>
      <div className="rule-xl" />
      <div style={{ fontWeight: 800, fontSize: 13 }}>Amount per serving</div>
      <div className="cal"><span className="k">Fluff</span><span className="v">{S.score == null ? '—' : S.score + '%'}</span></div>
      <div className="rule-m" /><div className="dv">% Daily Value*</div>
      <Row name="Saturated hype" note={'"game-changer", "secret", "10x"…'} val={T.hype + 'g'} dv={pct(T.hype, 3)} />
      <Row name="Artificial numbers" note="stats with no source next to them" val={T.number + 'g'} dv={pct(T.number, 2)} />
      <Row name="“Studies show”" note="study not included" val={T.weasel + 'g'} dv={pct(T.weasel, 1)} />
      <Row name="Added anecdotes" note="one person's story used as proof" val={T.anecdote + 'g'} dv={pct(T.anecdote, 2)} />
      <Row name="Myths" note="claims the research disputes" val={pending ? '…' : T.myth} dv={pending ? null : pct(T.myth, 1)} />
      <div className="rule-xl" />
      <Row first name="Research protein" note="claims the research backs" val={pending ? '…' : T.backed} dv={pending ? null : pct(T.backed, 2)} />
      <Row name="Source fibre" note="named researchers and studies" val={T.source + 'g'} dv={pct(T.source, 3)} />
      <div className="rule-m" />
      <div className="fps"><span>Facts per serving</span><span>{pending ? 'checking…' : checked ? `${T.backed} of ${checked} claims backed` : 'no claims to check'}</span></div>
      <div className="rule-m" />
      <div className="foot">* Percent Daily Values are based on a 2,000-word reading diet. Your tolerance for &quot;Agree?&quot; may vary.</div>
      <div className="ingr"><b>Ingredients:</b> {ingredients.length ? ingredients.join(', ') : 'plain sentences'}.</div>
      <div className="ingr"><b>{pending ? 'Evidence check in progress.' : T.myth ? `Contains: ${T.myth} claim${T.myth > 1 ? 's' : ''} the research disputes.` : 'Contains: no claims the research disputes.'}</b> {T.backed ? 'Made with real research.' : 'May contain traces of research.'} Best before: you check the source.</div>
    </div>
  );
}

function Tldr({ run, ev, pending }: { run: Run; ev: EvMap; pending: boolean }) {
  const truth = theTruth(run.claims, ev, pending);
  return (
    <div className="tldr">
      <div className="says"><div className="k">What the post says</div><p>{postSays(run.r, run.claims)}</p></div>
      <div className="truth"><div className="k">The truth</div><p>{truth.text}{truth.fact && <> What research on this topic found: “{truth.fact.quote}” <cite>({truth.fact.title}, {truth.fact.year})</cite></>}</p></div>
    </div>
  );
}

function Facts({ claims, ev, pending }: { claims: Claim[]; ev: EvMap; pending: boolean }) {
  const cards = claims.filter(c => { const r = ev[c.i]; return !r || (isResult(r) && FLUFFY.includes(r.verdict.key)); });
  return (
    <div className="block">
      <h3>Fluff → Fact</h3>
      <p className="sub">Where the post gets it wrong or can&apos;t back it up, here&apos;s what the research on that topic actually found.</p>
      <div className="facts">
        {!cards.length && !pending && <p className="sub" style={{ margin: 0 }}>Every claim we checked held up. No fluff to swap.</p>}
        {cards.map(c => {
          const r = ev[c.i], f = isResult(r) ? r.fact : null;
          return (
            <div key={c.i} className={`fact ${r ? '' : 'pending'}`}>
              <div className="said"><div className="k">Fluff</div><s>{c.s}</s></div>
              <div className="arrow"><span>→</span></div>
              <div className="real"><div className="k">The fact on this topic</div>
                {!r ? <p>Reading the research…</p> : f ? <>
                  <p>{f.sentence}</p>
                  <div className="src">From <a href={f.url} target="_blank" rel="noopener noreferrer">{f.title}</a> · {f.venue} {f.year} · {f.cites.toLocaleString()} citations</div>
                </> : <p>None of the papers we read states a clear finding on this exact topic. Treat the claim as unproven.</p>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PaperLi({ p }: { p: Paper }) {
  const st = { supports: 'Supports', contradicts: 'Pushes back', related: 'Related' }[p.stance!] + (p.weak && p.stance !== 'related' ? ' (weak source)' : '');
  return (
    <li><span className={`chip-s st-${p.stance}`}>{st}</span>
      <div><a href={p.url} target="_blank" rel="noopener noreferrer">{p.title}</a>
        <div className="meta">{p.venue || 'Unknown venue'} · {p.year || 'n.d.'} · {p.cites.toLocaleString()} citations</div>
        {p.quote && <q>“{p.quote}”</q>}</div></li>
  );
}
function EvCard({ c, res }: { c: Claim; res?: Result | { error: string } }) {
  const head = (stamp: React.ReactNode) => <div className="ev-head"><div className="ev-claim"><small>Claim</small>{c.s}</div>{stamp}</div>;
  if (!res) return <div className="ev loading" id={`s-${c.i}`}>{head(<div className="vstamp v-grey">Checking…</div>)}<div className="ev-body"><div className="skel" style={{ width: '70%' }} /><div className="skel" style={{ width: '90%' }} /></div></div>;
  if (!isResult(res)) return <div className="ev" id={`s-${c.i}`}>{head(<div className="vstamp v-grey">Not checked</div>)}<div className="ev-body"><div className="ev-why">{res.error}</div></div></div>;
  const v = res.verdict, V = VERDICTS[v.key], bad = ['contra', 'doubtful', 'contested'].includes(v.key);
  return (
    <div className="ev" id={`s-${c.i}`}>
      {head(<div className={`vstamp v-${V.tone}`}>{V.label}<small>{['none', 'unproven'].includes(v.key) ? `${res.papers.length} papers read` : `${v.conf}% confident`}</small></div>)}
      <div className="ev-body">
        <div className="ev-why">{v.why}</div>
        {v.best && <blockquote className="ev-quote"><span className="k">{bad ? 'What the research actually says' : 'What the research says'}</span>“{v.best.quote}”<cite>{v.best.title} · {v.best.venue} {v.best.year}</cite></blockquote>}
        {res.named.length > 0 && <div className="ev-named"><b>Named source:</b> {res.named.map(n => `${n.who} (${n.what})`).join('; ')}. {v.foundTheirPaper ? 'We found their work among the papers.' : 'It adds weight, but we could not confirm this exact finding in their papers.'}</div>}
        {res.reader && res.reader !== 'none' && <div className="ev-reader">{res.reader === 'ai' ? 'Read by an AI model (via the Inference Switchboard). Quotes are checked against each abstract.' : 'Read by the small in-browser model (the AI reader was off or busy).'}</div>}
        {res.papers.length > 0 && <details><summary>See the {res.papers.length} papers we read</summary><ul className="papers">{res.papers.map((p, i) => <PaperLi key={i} p={p} />)}</ul></details>}
      </div>
    </div>
  );
}
