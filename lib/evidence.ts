/* Evidence engine.
   1. Pick the sentences that make a checkable claim.
   2. Ask OpenAlex's meaning-based search for the closest papers (keyless, from the visitor's browser).
   3. Each paper's summary is read to decide: does it support the claim, contradict it, or neither?
      First choice: an AI model through the Inference Switchboard (/api/ai), which also picks the claims
      and phrases the search. If it's off or busy: a small open model (NLI) that runs in the browser.
      The AI only reads; papers always come from OpenAlex, and its quotes must be in the abstract.
   4. Add it up into a verdict that cites its papers and the sentence behind it.
   Named, trusted researchers are an add-on, never the whole verdict. */
import type { Analysis } from './engine';

const TJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
const NLI_MODEL = 'Xenova/nli-deberta-v3-xsmall'; // labels: 0 contradiction, 1 entailment, 2 neutral
const OA = 'https://api.openalex.org/works';

export type Claim = { i: number; s: string; clean: string; hyp: string; query: string; sc: number; ai?: boolean };
export type Reader = 'ai' | 'small' | 'none';
export type Paper = {
  rank: number; title: string; year: number; cites: number; venue: string; url: string; authors: string[];
  abstract?: string; e?: number; c?: number; quote?: string; qov?: number; stance?: 'supports' | 'contradicts' | 'related';
  weak?: boolean; finding?: string; fov?: number; _sents?: { s: string; ov: number }[];
};
export type VerdictKey = 'well' | 'partly' | 'contested' | 'doubtful' | 'contra' | 'unproven' | 'none';
export type Fact = { sentence: string; title: string; venue: string; year: number; cites: number; url: string };
export type Result = {
  claim: string; clean: string; papers: Paper[]; fact: Fact | null;
  verdict: { key: VerdictKey; conf: number; why: string; foundTheirPaper?: boolean; best: { title: string; quote: string; venue: string; year: number } | null };
  named: { who: string; what: string }[]; at: number; reader?: Reader;
};

const TRUSTED = [
  { re: /\bbinet\b|\bpeter field\b|\bbinet\s*&\s*field/i, who: 'Les Binet & Peter Field', what: 'IPA advertising-effectiveness researchers', w: 1, names: ['binet', 'field'] },
  { re: /ehrenberg[- ]bass|byron sharp|\bsharp's\b/i, who: 'Ehrenberg-Bass Institute / Byron Sharp', what: 'marketing science research centre', w: 1, names: ['sharp', 'romaniuk', 'dawes'] },
  { re: /\bromaniuk\b/i, who: 'Jenni Romaniuk', what: 'Ehrenberg-Bass brand researcher', w: 1, names: ['romaniuk'] },
  { re: /\bIPA\b/, who: 'IPA', what: 'UK ad industry body with a large effectiveness databank', w: 0.8, names: [] },
  { re: /\bkahneman\b/i, who: 'Daniel Kahneman', what: 'Nobel-winning psychologist', w: 1, names: ['kahneman'] },
  { re: /\bthaler\b/i, who: 'Richard Thaler', what: 'Nobel-winning behavioural economist', w: 1, names: ['thaler'] },
  { re: /\bcialdini\b/i, who: 'Robert Cialdini', what: 'persuasion researcher', w: 1, names: ['cialdini'] },
  { re: /system1|orlando wood/i, who: 'System1 / Orlando Wood', what: 'ad-testing researchers (industry)', w: 0.7, names: ['wood'] },
  { re: /ebiquity|paul dyson/i, who: 'Ebiquity / Paul Dyson', what: 'media-effectiveness analysts (industry)', w: 0.7, names: ['dyson'] },
  { re: /\bnielsen\b|\bkantar\b|brandz/i, who: 'Nielsen / Kantar', what: 'market research firms (industry data)', w: 0.6, names: [] },
  { re: /mckinsey|gartner|forrester|harvard business review|\bHBR\b/i, who: 'Consultancy / business press', what: 'industry source, not peer-reviewed', w: 0.35, names: [] },
];
const TOP_VENUES = /journal of marketing|journal of consumer research|marketing science|academy of marketing science|journal of consumer psychology|research in marketing|journal of retailing|journal of advertising|psychological science|management science|psychology & marketing|psychology and marketing|european journal of marketing|journal of business research|nature|science|pnas|proceedings of the national academy|personality and social psychology|journal of economic|american economic/i;

const STOP = new Set('a an the and or but if then than that this these those is are was were be been being to of in on for with as at by from it its into about over after before so very just now more most less much many your you we our i my me they them their he she his her what which who whom do does did not no yes can could will would should may might must also only even still such there here up down out new old one two'.split(' '));
const words = (s: string) => (s.toLowerCase().match(/[a-z][a-z'-]+/g) || []).filter(w => !STOP.has(w) && w.length > 2);

/* ---------- 1. which sentences are claims? ---------- */
const CAUSAL = /\b(drives?|leads? to|causes?|increases?|decreases?|boosts?|lifts?|reduces?|improves?|makes?|grows?|grew|beats?|outperforms?|works?|sells?|matters?|predicts?|costs?|is dead|are dead|faster|slower|better|worse|more than|less than|cheaper|bigger|higher|lower|most|always|never)\b/i;
const GENERAL = /\b(people|consumers?|customers?|buyers?|shoppers?|users?|audiences?|brands?|ads?|advert\w*|marketing|marketers?|campaigns?|tv|television|attention|decisions?|purchases?|loyalty|emotion\w*|logic|sales|growth|price\w*|purpose|retention|acquisition|engagement|content)\b/i;
export function cleanClaim(s: string) {
  return s.replace(/^(unpopular opinion|remember|here's the thing|fact|truth)\s*[:,-]\s*/i, '')
    .replace(/^(studies|research|science|data|statistics|experts?)\s+(show|shows|says|say|proves?|have shown|agree)s?\s+(that\s+)?/i, '')
    .replace(/[\u{1F300}-\u{1FAFF}☀-➿]/gu, '').replace(/\s+/g, ' ').trim();
}
export function pickClaims(analysis: Analysis, max = 4): Claim[] {
  const scored = analysis.sentences.map((x, i) => {
    const s = x.s, w = words(s).length; let sc = 0;
    if (/\d/.test(s)) sc += 2; if (CAUSAL.test(s)) sc += 2; if (GENERAL.test(s)) sc += 1; if (x.f.weasel) sc += 1; if (x.f.source) sc += 1;
    if (/\?\s*$/.test(s) || w < 4) sc -= 6;
    if (x.f.anecdote && !x.f.weasel) sc -= 4;                       // one person's story: nothing to look up
    if (/\b(i'd|i’d|i would|i'll|i’ll|i'm|i’m|i am|we'd|we’d|we'll|we’ll|let's|let’s)\b/i.test(s)) sc -= 3; // plans and opinions
    if (/^(i|we|my|our)\b/i.test(s) && !GENERAL.test(s.replace(/^(i|we)\b.*?\b(brand|client)\b/i, ''))) sc -= 2;
    const clean = cleanClaim(s);
    // judge the main assertion: drop a trailing "not X" / "rather than X"
    const core = clean.replace(/[,;:]?\s*(?:and\s+)?\b(?:not|rather than|instead of)\b.*$/i, '').trim();
    // and drop the attribution ("X's analysis found that…"): papers state findings, not who found them
    const m = core.match(/^(.{0,160}?)\b(?:shows?|showed|found|finds|suggests?|says|said|reports?|reported|demonstrates?|proves?)\s+(?:that\s*,?\s*)?(.*)$/i);
    const bare = m && m[2].split(/\s+/).length >= 6 ? m[2].replace(/^[,\s]+/, '') : core;
    const hyp = bare.split(/\s+/).length >= 6 ? bare : clean;
    // sentences that lean on the one before borrow its words for the search
    const back = /\b(their|this|that|these|those|it|they)\b/i.test(s.split(/\s+/).slice(0, 6).join(' ')) && i > 0;
    if (back && !GENERAL.test(s)) sc -= 4;
    const query = back ? cleanClaim(analysis.sentences[i - 1].s) + ' ' + clean : clean;
    return { i, s, clean, hyp, query, sc };
  }).filter(c => c.sc >= 3 && c.clean.length > 15);
  return scored.sort((a, b) => b.sc - a.sc).slice(0, max).sort((a, b) => a.i - b.i);
}
const trustedIn = (s: string) => TRUSTED.filter(t => t.re.test(s));

/* ---------- optional AI reader (server route -> Inference Switchboard) ---------- */
let aiOff = false; // the route said "not configured": stop asking for this visit
let aiBusyUntil = 0;
async function askAI(body: object): Promise<any | null> {
  if (aiOff || Date.now() < aiBusyUntil) return null;
  try {
    const res = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
    if (res.status === 501) { aiOff = true; return null; }
    if (!res.ok) { if (res.status === 503 || res.status === 429) aiBusyUntil = Date.now() + 60_000; return null; }
    return await res.json();
  } catch { return null; }
}
/** AI picks the claims and phrases a research-style search. null = use the rule-based pickClaims. */
export async function aiClaims(analysis: Analysis, max = 4): Promise<Claim[] | null> {
  const d = await askAI({ task: 'claims', sentences: analysis.sentences.map(x => x.s) });
  if (!d || !Array.isArray(d.claims)) return null;
  const out: Claim[] = d.claims.slice(0, max).map((c: { i: number; claim: string; query: string }, k: number) => {
    const s = analysis.sentences[c.i]?.s; if (!s) return null;
    return { i: c.i, s, clean: cleanClaim(s), hyp: c.claim, query: c.query, sc: 10 - k, ai: true };
  }).filter(Boolean);
  return out.sort((a, b) => a.i - b.i);
}
type AIRead = { n: number; stance: 'supports' | 'contradicts' | 'related'; strength: number; quote: string };
async function aiJudge(claim: string, papers: Paper[]): Promise<AIRead[] | null> {
  const d = await askAI({ task: 'judge', claim, papers: papers.map(p => ({ title: p.title, abstract: p.abstract })) });
  return d && Array.isArray(d.papers) && d.papers.length ? d.papers : null;
}

/* ---------- 2. find papers ---------- */
function abstractOf(inv: Record<string, number[]> | null) {
  if (!inv) return ''; const a: string[] = [];
  for (const [w, ps] of Object.entries(inv)) for (const p of ps) a[p] = w;
  return a.filter(Boolean).join(' ');
}
let lastCall = 0;
async function search(q: string): Promise<Paper[]> {
  const wait = Math.max(0, lastCall + 1100 - Date.now()); if (wait) await new Promise(r => setTimeout(r, wait)); lastCall = Date.now();
  const u = new URL(OA);
  u.searchParams.set('search.semantic', q.slice(0, 600));
  u.searchParams.set('filter', 'has_abstract:true,language:en');
  u.searchParams.set('per_page', '6');
  u.searchParams.set('select', 'id,doi,title,publication_year,cited_by_count,primary_location,abstract_inverted_index,authorships');
  const res = await fetch(u);
  if (res.status === 429) throw Object.assign(new Error('limit'), { code: 'limit' });
  if (!res.ok) throw new Error('OpenAlex ' + res.status);
  const d = await res.json();
  return (d.results || []).map((w: any, rank: number) => ({
    rank, title: w.title || '', year: w.publication_year, cites: w.cited_by_count || 0,
    venue: w.primary_location?.source?.display_name || '', url: w.doi || w.id,
    abstract: abstractOf(w.abstract_inverted_index),
    authors: (w.authorships || []).map((a: any) => a.author?.display_name || '').filter(Boolean),
  })).filter((p: Paper) => (p.abstract || '').length > 80);
}

/* ---------- 3. read summaries with the NLI model ---------- */
let modelP: Promise<{ tok: any; model: any }> | null = null;
// load from the CDN at runtime so the bundler never touches it
const importUrl = (u: string) => (new Function('u', 'return import(u)'))(u) as Promise<any>;
export function loadModel(onStatus?: (t: string) => void) {
  if (!modelP) modelP = (async () => {
    onStatus?.('Loading the research reader (one-time download, about 90 MB)…');
    const T = await importUrl(TJS);
    T.env.allowLocalModels = false;
    const tok = await T.AutoTokenizer.from_pretrained(NLI_MODEL);
    const model = await T.AutoModelForSequenceClassification.from_pretrained(NLI_MODEL, { dtype: 'q8' });
    return { tok, model };
  })();
  return modelP;
}
const FINDING = /\b(found|finds?|shows?|showed|shown|results?|reveal\w*|suggest\w*|indicat\w*|evidence|increas\w*|decreas\w*|higher|lower|effects?|predict\w*|associated|significant\w*)\b|\d/i;
const softmax = (a: number[]) => { const m = Math.max(...a), e = a.map(v => Math.exp(v - m)), s = e.reduce((x, y) => x + y, 0); return e.map(v => v / s); };
async function nli(pairs: [string, string][]) {
  const { tok, model } = await modelP!; const out: { c: number; e: number; n: number }[] = [];
  for (let i = 0; i < pairs.length; i += 8) {
    const b = pairs.slice(i, i + 8);
    const inputs = tok(b.map(p => p[0]), { text_pair: b.map(p => p[1]), padding: true, truncation: true, max_length: 256 });
    const { logits } = await model(inputs);
    for (const row of logits.tolist()) { const [c, e, n] = softmax(row); out.push({ c, e, n }); }
  }
  return out;
}
const sentencesOf = (t: string) => t.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z(])/).map(s => s.trim()).filter(s => s.length > 30 && s.length < 400);

/* ---------- 4. verdict ---------- */
const weightOf = (p: Paper) => (1 / (1 + p.rank * 0.25)) * (0.6 + 0.4 * Math.min(1, Math.log10(p.cites + 1) / 3)) * (TOP_VENUES.test(p.venue) ? 1.25 : 1);
const recency = (y: number) => !y ? 0.8 : y >= 2015 ? 1.35 : y >= 2005 ? 1.1 : y >= 1995 ? 0.85 : 0.6;
const factScore = (p: Paper) => weightOf(p) * ((p.fov || 0) + 1) * recency(p.year);

export const VERDICTS: Record<VerdictKey, { label: string; tone: string }> = {
  well: { label: 'Well supported', tone: 'good' }, partly: { label: 'Partly supported', tone: 'okay' },
  contested: { label: 'Contested', tone: 'mid' }, doubtful: { label: 'Doubtful', tone: 'warn' },
  contra: { label: 'Contradicted', tone: 'bad' }, unproven: { label: 'Not proven', tone: 'grey' }, none: { label: 'No research found', tone: 'grey' },
};
function judge(papers: Paper[], named: typeof TRUSTED) {
  if (!papers.length) return { key: 'none' as VerdictKey, conf: 0, why: 'We could not find research on this claim.', best: null as Paper | null, foundTheirPaper: false };
  let S = 0, C = 0, R = 0;
  const sup = papers.filter(p => p.stance === 'supports' && !p.weak), con = papers.filter(p => p.stance === 'contradicts' && !p.weak);
  const weakOnly = !sup.length && !con.length && papers.some(p => p.stance !== 'related');
  papers.forEach(p => { if (p.weak) return; const w = weightOf(p); R += w; if (p.stance === 'supports') S += w * p.e!; if (p.stance === 'contradicts') C += w * p.c!; });
  const namedW = named.reduce((a, t) => a + t.w, 0);
  const foundTheirPaper = papers.some(p => named.some(t => t.names.some(n => p.authors.join(' ').toLowerCase().includes(n))));
  const Sx = S + Math.min(namedW, 1) * 0.6 + (foundTheirPaper ? 0.6 : 0);
  let key: VerdictKey;
  if (sup.length >= 2 && !con.length) key = 'well';
  else if (sup.length && !con.length) key = Sx >= 1.2 ? 'well' : 'partly';
  else if (sup.length && con.length) key = Sx > C * 1.8 ? 'partly' : C > Sx * 1.8 ? 'doubtful' : 'contested';
  else if (con.length) key = con.length >= 2 || C >= 1 ? 'contra' : 'doubtful';
  else key = namedW >= 0.8 ? 'partly' : 'unproven';
  const weakNote = weakOnly ? ' The only paper that takes a side is a weak source (no journal, few citations), so it does not count.' : '';
  const margin = Math.abs(Sx - C) / (R || 1);
  const conf = Math.round(Math.min(92, 35 + 40 * margin + 6 * Math.max(sup.length, con.length) + (foundTheirPaper ? 8 : 0)));
  const best = (key === 'contra' || key === 'doubtful') ? con[0] : sup[0] || con[0] || null;
  const n = papers.length;
  let why: string;
  if (key === 'well') why = `${sup.length} of the ${n} closest papers back this, and none push back.`;
  else if (key === 'partly') why = sup.length ? `One of the ${n} closest papers backs this; the others study the topic without testing this exact claim.` : 'No paper we found tests this directly, but it comes from a named research source.';
  else if (key === 'contested') why = `The research disagrees: ${sup.length} paper${sup.length > 1 ? 's' : ''} back this and ${con.length} push${con.length > 1 ? '' : 'es'} back.`;
  else if (key === 'doubtful') why = 'More of the evidence we found points the other way than supports it.';
  else if (key === 'contra') why = 'The closest research points the other way.';
  else why = `Research on this topic exists, but none of the ${n} closest papers backs this claim as stated.`;
  return { key, conf, why: why + weakNote, best, foundTheirPaper };
}

/* ---------- public: check one claim ---------- */
const cacheKey = (s: string, r: Reader) => `bsf.ev5.${r}.` + s.toLowerCase().replace(/\W+/g, ' ').trim().slice(0, 160);
export async function checkClaim(claim: Claim, onStatus?: (t: string) => void): Promise<Result> {
  try { const c = localStorage.getItem(cacheKey(claim.clean, 'ai')) || (aiOff ? localStorage.getItem(cacheKey(claim.clean, 'small')) : null); if (c) return JSON.parse(c); } catch { /* private mode */ }
  const named = trustedIn(claim.s);
  onStatus?.('Searching 300M+ papers on OpenAlex…');
  let papers = await search(claim.query || claim.clean);
  if (!papers.length && claim.ai) papers = await search(claim.clean); // AI phrasing found nothing: try the post's own words
  let fact: Fact | null = null, reader: Reader = 'none';
  if (papers.length) {
    const hyp = claim.hyp || claim.clean;
    const cw = new Set(words((claim.query || '') + ' ' + claim.clean));
    onStatus?.(`Reading ${papers.length} research summaries…`);
    const ai = await aiJudge(hyp, papers);
    if (ai) {
      reader = 'ai';
      papers.forEach(p => { p.e = 0; p.c = 0; p.quote = ''; p.stance = 'related'; });
      for (const r of ai) {
        const p = papers[r.n]; if (!p) continue;
        p.quote = r.quote;
        // map the AI's reading onto the same scale the verdict maths uses; weak readings stay "related"
        if (r.stance === 'supports' && r.strength >= 0.35) { p.stance = 'supports'; p.e = 0.65 + 0.3 * r.strength; }
        if (r.stance === 'contradicts' && r.strength >= 0.35) { p.stance = 'contradicts'; p.c = 0.8 + 0.15 * r.strength; }
      }
    } else {
    let readerOK = true;
    try { await loadModel(onStatus); } catch (e) { readerOK = false; modelP = null; console.warn('reader failed', e); }
    onStatus?.(`Reading ${papers.length} research summaries…`);
    const pairs: [string, string][] = [], owner: [number, { s: string; ov: number }][] = [];
    papers.forEach((p, pi) => {
      const sents = sentencesOf(p.abstract!);
      const ranked = sents.map((s, si) => ({ s, ov: words(s).filter(w => cw.has(w)).length, last: si === sents.length - 1 }))
        .sort((a, b) => (b.ov + (b.last ? 1 : 0)) - (a.ov + (a.last ? 1 : 0))).slice(0, 5);
      p._sents = ranked;
      ranked.forEach(r => { pairs.push([r.s, hyp]); owner.push([pi, r]); });
    });
    let scores: { c: number; e: number; n: number }[] | null = null;
    if (readerOK) { try { scores = await nli(pairs); } catch (e) { console.warn('nli failed', e); } }
    reader = scores ? 'small' : 'none';
    if (!scores) scores = pairs.map(() => ({ c: 0, e: 0, n: 1 }));
    papers.forEach(p => { p.e = 0; p.c = 0; p.quote = ''; p.qov = 0; });
    scores.forEach((sc, k) => {
      const [pi, r] = owner[k], p = papers[pi];
      const relevant = r.ov >= 2; // ignore stance from sentences that barely share the topic
      if (relevant && sc.e > p.e!) { p.e = sc.e; if (sc.e >= sc.c) { p.quote = r.s; p.qov = r.ov; } }
      if (r.ov >= 3 && sc.c > p.c!) { p.c = sc.c; if (sc.c > sc.e) { p.quote = r.s; p.qov = r.ov; } }
      if (!p.quote) p.quote = r.s;
    });
    papers.forEach(p => {
      p.stance = p.e! >= 0.65 && p.e! > p.c! + 0.2 ? 'supports' : p.c! >= 0.8 && p.c! > p.e! + 0.5 ? 'contradicts' : 'related';
    });
    }
    papers.forEach(p => {
      if (!p.quote) p.quote = p._sents?.[0]?.s || sentencesOf(p.abstract!)[0] || '';
      p.weak = p.cites < 10 && !TOP_VENUES.test(p.venue);
      // the paper's own finding on this topic, for "Fluff -> Fact"
      const fs = sentencesOf(p.abstract!).map(x => x.replace(/^(discussion|results?|conclusions?|findings?|purpose|background|implications?)\s*:\s*/i, ''))
        .map(x => ({ x, ov: words(x).filter(w => cw.has(w)).length + (/\d/.test(x) ? 1.5 : 0) - (/these results|this (study|paper)|we (discuss|propose|review)/i.test(x) ? 1 : 0) }))
        .filter(o => FINDING.test(o.x)).sort((a, b) => b.ov - a.ov);
      p.finding = fs[0] && fs[0].ov >= 2 ? fs[0].x : ''; p.fov = fs[0] ? fs[0].ov : 0;
      delete p._sents; delete p.abstract;
    });
    const con = papers.find(p => !p.weak && p.stance === 'contradicts' && p.quote);
    const cand = papers.filter(p => !p.weak && p.finding).sort((a, b) => factScore(b) - factScore(a))[0];
    const pick = con ? { p: con, s: con.quote! } : cand ? { p: cand, s: cand.finding! } : null;
    fact = pick ? { sentence: pick.s, title: pick.p.title, venue: pick.p.venue, year: pick.p.year, cites: pick.p.cites, url: pick.p.url } : null;
    const order = { supports: 0, contradicts: 0, related: 1 };
    papers.sort((a, b) => order[a.stance!] - order[b.stance!] || a.rank - b.rank);
  }
  const v = judge(papers, named);
  const noReader = reader === 'none';
  if (noReader && papers.length) { v.key = 'unproven'; v.why = 'We found these papers but could not load the reader to judge them. Read them below.'; }
  const out: Result = {
    claim: claim.s, clean: claim.clean, papers, fact,
    verdict: { key: v.key, conf: v.conf, why: v.why, foundTheirPaper: v.foundTheirPaper, best: v.best ? { title: v.best.title, quote: v.best.quote!, venue: v.best.venue, year: v.best.year } : null },
    named: named.map(t => ({ who: t.who, what: t.what })), at: Date.now(), reader,
  };
  if (!noReader) { try { localStorage.setItem(cacheKey(claim.clean, reader), JSON.stringify(out)); } catch { /* full */ } }
  return out;
}
