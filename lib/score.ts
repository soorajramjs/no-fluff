/* Turns rule signals + evidence verdicts into the fluff score, grade and plain-English summaries. */
import type { Analysis, Sentence } from './engine';
import type { Claim, Result } from './evidence';

export type EvMap = Record<number, Result | { error: string }>;
export const isResult = (x: unknown): x is Result => !!x && typeof x === 'object' && 'verdict' in (x as object);

const VW: Record<string, [number, number]> = { well: [5, 0], partly: [2.5, 0], contested: [0, 1.5], doubtful: [0, 3], contra: [0, 5], unproven: [0, 2], none: [0, 1] };
const DISPUTED = ['contra', 'doubtful', 'contested'], BACKED = ['well', 'partly'];
export const FLUFFY = ['contra', 'doubtful', 'contested', 'unproven', 'none'];

export const GRADES = [
  { g: 'A', name: 'Sourced', text: 'Claims point to research you can check.', color: '#1e8f4e' },
  { g: 'B', name: 'Mostly sourced', text: 'Largely backed up, a few loose ends.', color: '#7ac143' },
  { g: 'C', name: 'Mixed bag', text: 'Half research, half vibes.', color: '#f6c400' },
  { g: 'D', name: 'Mostly vibes', text: 'Sounds sure of itself, little backing.', color: '#ef7d00' },
  { g: 'E', name: 'Pure fluff', text: 'No sources, and research does not back it.', color: '#e4362b' },
];

export type Summary = {
  score: number | null; grade: number; tone: 'good' | 'mid' | 'bad' | 'none';
  T: Analysis['T'] & { myth: number; backed: number };
  sentences: Sentence[]; opinionOnly: boolean;
};
export function summarize(r: Analysis, ev: EvMap, claims: Claim[]): Summary {
  let bad = 0, good = 0, plain = 0;
  const T = { ...r.T, myth: 0, backed: 0 };
  const sentences = r.sentences.map((x, i) => {
    let b = x.bad, g = x.good; const e = ev[i];
    if (isResult(e)) {
      const [gg, bb] = VW[e.verdict.key] || [0, 0]; g += gg; b += bb;
      if (DISPUTED.includes(e.verdict.key)) T.myth++;
      if (BACKED.includes(e.verdict.key)) T.backed++;
    }
    bad += b; good += g; if (!b && !g) plain++;
    return { ...x, bad: b, good: g };
  });
  // plain sentences add neutral weight, so one stray phrase in a long sensible post doesn't read as fluff
  const score = (bad + good) < 1 ? null : Math.round(100 * (bad + 2) / (bad + good + 4 + plain * 0.6));
  const opinionOnly = claims.length === 0 && T.source === 0; // nothing pretends to be a fact
  const grade = score == null || opinionOnly ? -1 : Math.min(4, Math.floor(score / 20));
  const tone = opinionOnly || score == null ? 'none' : score < 40 ? 'good' : score < 60 ? 'mid' : 'bad';
  return { score, grade, tone, T, sentences, opinionOnly };
}

const trim = (t: string, n: number) => { const w = t.split(/\s+/); return w.length > n ? w.slice(0, n).join(' ').replace(/[,;:]$/, '') + '…' : t; };
const noEmoji = (t: string) => t.replace(/[\u{1F300}-\u{1FAFF}☀-➿]/gu, '').trim();

export function postSays(r: Analysis, claims: Claim[]) {
  const gist: string[] = [];
  for (const x of r.sentences) {
    if (gist.join(' ').split(/\s+/).length > 22) break;
    const fragment = !/[.!?…"”')]$/.test(x.s) && x.s.split(/\s+/).length < 6; // headings, hashtags
    if (fragment || (/\?\s*$/.test(x.s) && gist.length)) continue;
    gist.push(x.s);
  }
  const top = claims.slice().sort((a, b) => b.sc - a.sc)[0];
  const T = r.T, extras: string[] = [];
  if (T.anecdote) extras.push('a personal story as proof');
  if (T.number) extras.push(`${T.number} number${T.number > 1 ? 's' : ''} with no source`);
  if (T.weasel) extras.push('"studies show" with no study named');
  return `“${trim(noEmoji(gist.join(' ')), 22)}”` +
    (top && !gist.includes(top.s) ? ` Its main claim: ${trim(top.clean.replace(/[.!]+$/, ''), 28)}.` : '') +
    (extras.length ? ` It leans on ${extras.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : '');
}

export function theTruth(claims: Claim[], ev: EvMap, pending: boolean): { text: string; fact?: { quote: string; title: string; year: number } } {
  if (!claims.length) return { text: "There's nothing here to fact-check: no claims about how people or markets behave. Read it as one person's view, not as evidence." };
  const res = Object.values(ev).filter(isResult);
  if (pending && !res.length) return { text: 'Checking the claims against research papers…' };
  const n = claims.length;
  const backed = res.filter(x => BACKED.includes(x.verdict.key)).length;
  const disputed = res.filter(x => DISPUTED.includes(x.verdict.key)).length;
  const unproven = res.filter(x => ['unproven', 'none'].includes(x.verdict.key)).length;
  const lead = backed === n ? 'It mostly holds up.' : backed === 0 && disputed ? 'The research does not back it.' : backed === 0 ? 'None of it is backed by research.' : 'Only part of it holds up.';
  const parts = [backed ? `${backed} backed` : 'none backed'];
  if (disputed) parts.push(`${disputed} disputed`);
  if (unproven) parts.push(`${unproven} with no research behind ${unproven > 1 ? 'them' : 'it'}`);
  const f = res.map(x => x.fact).find(Boolean);
  return {
    text: `${lead} Of ${n} claim${n > 1 ? 's' : ''} checked${pending ? ' so far' : ''}: ${parts.join(', ')}.`,
    fact: f ? { quote: trim(f.sentence, 24), title: f.title, year: f.year } : undefined,
  };
}
