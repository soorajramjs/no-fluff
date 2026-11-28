/* Rules layer: spots fluff signals in a post. No AI, no network. */

export type Kind = 'source' | 'weasel' | 'hype' | 'anecdote' | 'number';
export type Mark = { s: number; e: number; kind: Kind };
export type Note = { tone: 'good' | 'mid' | 'bad'; title: string; body: string[]; n?: number };
export type Sentence = {
  s: string; marks: Mark[]; note: Note | null;
  f: Record<Kind, number>; bad: number; good: number;
};
export type Analysis = {
  text: string; sentences: Sentence[];
  T: Record<Kind, number>; phrases: Record<Kind, string[]>;
};

const WEASEL = ["studies show","studies have shown","research shows","research says","research proves","science says","science shows","experts agree","experts say","data shows","data says","statistics show","it's proven","it is proven","proven to","everyone knows","it's a fact","numbers don't lie"];
const HYPE = ["unpopular opinion","nobody talks about","no one talks about","game-changer","game changer","secret","hack","revolutionary","guaranteed","go short or go home","is dead","crushing it","the only way","never fails","always works","mind-blowing","agree?","thoughts?","let that sink in","here's the thing","most people don't","viral"];
const ANECDOTE = ["i tested","i tried","i tell every","in my experience","my last brand","my client","we got","i got","i've seen","trust me","from my experience","my team"];
const SOURCES = ["binet","les binet","peter field","byron sharp","sharp","ehrenberg-bass","ehrenberg bass","kahneman","nielsen","kantar","system1","orlando wood","ebiquity","paul dyson","romaniuk","cialdini","thaler","mckinsey","gartner","forrester","journal of marketing","harvard business review","brandz","thinkbox","b2b institute","unilever"];
const SOURCES_CASED = ["IPA","WARC","HBR"];
const NUMBER = /\b\d+(?:[.,]\d+)?\s?(?:%|x\b|percent|per cent|times\b|seconds?\b)|\b\d{2,3}\/\d{2,3}\b/gi;
const CITE = [/\((?:19|20)\d{2}\)/g, /\b(?:19|20)\d{2}\)/g, /\bet al\.?/gi, /https?:\/\/\S+/gi, /\bdoi\b/gi];

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

function findAll(text: string, list: string[], kind: Kind, cased = false): Mark[] {
  const out: Mark[] = []; const hay = cased ? text : text.toLowerCase();
  for (const term of list) {
    const t = cased ? term : term.toLowerCase();
    let i = hay.indexOf(t);
    while (i > -1) {
      const before = hay[i - 1], after = hay[i + t.length];
      const okB = !before || !/[a-z0-9]/i.test(before) || /^\W/.test(t);
      const okA = !after || !/[a-z0-9]/i.test(after) || /\W$/.test(t);
      if (okB && okA) out.push({ s: i, e: i + t.length, kind });
      i = hay.indexOf(t, i + 1);
    }
  }
  return out;
}
function findRe(text: string, re: RegExp, kind: Kind): Mark[] {
  const out: Mark[] = []; re.lastIndex = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(text))) { out.push({ s: m.index, e: m.index + m[0].length, kind }); if (!re.global) break; }
  return out;
}
const splitSentences = (p: string) => p.split(/(?<=[.!?])\s+(?=[A-Z0-9"'“])/).map(s => s.trim()).filter(Boolean);

export function analyse(text: string): Analysis {
  const paras = text.split(/\n\s*\n/).map(p => p.replace(/[ \t]+/g, ' ').trim()).filter(Boolean);
  const T: Record<Kind, number> = { source: 0, weasel: 0, hype: 0, anecdote: 0, number: 0 };
  const phrases: Record<Kind, string[]> = { source: [], weasel: [], hype: [], anecdote: [], number: [] };
  let n = 0;
  // LinkedIn posts break lines instead of using full stops, so every line counts as a sentence too
  const sentences = paras.flatMap(p => p.split(/\n+/).flatMap(line => splitSentences(line.replace(/\s+/g, ' ').trim()))).map(s => {
    const marks = [
      ...findAll(s, SOURCES, 'source'), ...findAll(s, SOURCES_CASED, 'source', true),
      ...CITE.flatMap(re => findRe(s, re, 'source')),
      ...findAll(s, WEASEL, 'weasel'), ...findAll(s, HYPE, 'hype'), ...findAll(s, ANECDOTE, 'anecdote'),
    ];
    if (!marks.some(m => m.kind === 'source')) marks.push(...findRe(s, NUMBER, 'number'));
    marks.sort((a, b) => a.s - b.s || (b.e - b.s) - (a.e - a.s));
    const clean: Mark[] = []; let end = -1;
    for (const m of marks) if (m.s >= end) { clean.push(m); end = m.e; }
    clean.forEach(m => phrases[m.kind].push(s.slice(m.s, m.e)));
    const k = (kind: Kind) => clean.filter(m => m.kind === kind).length;
    const f: Record<Kind, number> = { source: k('source'), weasel: k('weasel'), hype: k('hype'), anecdote: k('anecdote'), number: k('number') };
    (Object.keys(f) as Kind[]).forEach(key => T[key] += f[key]);
    const bad = f.weasel * 3 + f.hype * 1.5 + f.anecdote * 1.5 + f.number * 2;
    const good = Math.min(f.source, 2) * 3;
    let note: Note | null = null;
    const bits: string[] = [];
    if (f.weasel) bits.push("Says research backs it, but doesn't say which research.");
    if (f.number) bits.push("A number with nothing behind it. Where's it from?");
    if (f.anecdote) bits.push("One person's story, not evidence that it works for others.");
    if (f.hype) bits.push('Hype words doing the persuading.');
    if (bits.length) note = { tone: f.source ? 'mid' : 'bad', title: f.weasel ? 'Which study?' : f.number ? 'Says who?' : f.anecdote ? 'One story' : 'Hype', body: bits };
    else if (f.source) note = { tone: 'good', title: 'Names its source', body: ['Points to a named researcher or study you can check.'] };
    if (note) note.n = ++n;
    return { s, marks: clean, note, f, bad, good };
  });
  return { text, sentences, T, phrases };
}

export function markHTML(x: Sentence) {
  let h = '', i = 0;
  for (const m of x.marks) { h += esc(x.s.slice(i, m.s)) + `<mark class="m-${m.kind}">${esc(x.s.slice(m.s, m.e))}</mark>`; i = m.e; }
  return h + esc(x.s.slice(i));
}

export const SAMPLES = [
`Unpopular opinion: TV advertising is dead. 🚀

Studies show that the average attention span is now 8 seconds, less than a goldfish. That's why I tell every client: go short or go home.

I tested this with my last brand and we got 10x engagement in just 2 weeks.

Remember, 95% of purchase decisions are made by the subconscious mind. Emotion sells. Logic doesn't.

The secret nobody talks about? Consistency. Agree?`,
`Binet & Field's analysis of the IPA Databank (The Long and the Short of It, 2013) found that, on average, the most effective B2C budgets split roughly 60% brand building and 40% activation.

The Ehrenberg-Bass Institute's work, summarised in Byron Sharp's How Brands Grow (2010), shows brands grow mainly by increasing penetration, reaching more light buyers, not by deepening loyalty.

The ratio isn't fixed: their later B2B work suggests a split closer to 46/54.

So before you cut brand spend for performance, look at the time horizon you're measuring.`,
`Purpose-driven brands grow faster. Unilever said its sustainable living brands grew 69% faster than the rest.

People buy on emotion and justify with logic.

In my experience, most teams need 7 touchpoints before anyone buys. It costs 5x more to acquire a new customer than to keep one.

Kantar's BrandZ data suggests brands seen as meaningful and different can charge a price premium.`,
];
export const SAMPLE_NAMES = ['The guru', 'The strategist', 'In between'];
