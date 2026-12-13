/* Optional AI reader, through the Inference Switchboard.
   Two jobs, both checked here before anything reaches the browser:
   - claims: pick the checkable claims in a post and phrase a research-style search for each
   - judge:  read the papers OpenAlex found and say, per paper, supports / contradicts / related,
             quoting the exact sentence. A quote that isn't in the abstract is thrown out.
   The AI never supplies evidence: papers only ever come from OpenAlex. The grade maths stays in lib/.
   Not configured, busy or broken: 501/503, and the browser uses the small in-browser reader instead. */
import { aiAvailable, aiConfigured, askJson } from '@/lib/switchboard';

export const runtime = 'nodejs';

// light per-visitor guard on top of the switchboard's daily cap for this app
const hits = new Map<string, number[]>();
function tooMany(ip: string) {
  const now = Date.now(), win = 10 * 60_000, list = (hits.get(ip) || []).filter(t => now - t < win);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 40;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
const str = (v: unknown, max: number) => (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim().slice(0, max);

const CLAIMS_SYS = `You help a fact-checking tool for marketing posts. You get the numbered sentences of a post.
Pick at most 4 sentences that make a general, checkable claim about how people, brands, ads or markets behave
(a cause, an effect, a comparison or a number). Skip personal stories, plans, opinions, questions and calls to action.
For each, return:
- "i": the sentence number
- "claim": the claim restated as one plain, testable sentence (keep its meaning and numbers, drop hype and attribution)
- "query": a short search phrase in the words a research paper would use (8-16 words, no names of people or firms)
Reply as JSON: {"claims":[{"i":0,"claim":"...","query":"..."}]}. If nothing is checkable, reply {"claims":[]}.`;

const JUDGE_SYS = `You read research abstracts for a fact-checking tool. You get one claim and numbered abstracts.
For each abstract decide, from the abstract alone:
- "supports": its findings back the claim as stated
- "contradicts": its findings point against the claim
- "related": same topic, but it does not test this claim (also when unsure)
Be strict: a paper about the topic is "related" unless its results speak to the claim.
For each, return "n", "stance", "strength" (0 to 1, how directly the finding speaks to the claim) and
"quote": the single sentence from that abstract that best shows it, copied exactly.
Reply as JSON: {"papers":[{"n":0,"stance":"related","strength":0.3,"quote":"..."}]}`;

export async function POST(req: Request) {
  if (!aiConfigured()) return Response.json({ error: 'off' }, { status: 501 });
  if (!aiAvailable()) return Response.json({ error: 'busy' }, { status: 503 });
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'local';
  if (tooMany(ip)) return Response.json({ error: 'slow down' }, { status: 429 });

  let body: any;
  try { body = await req.json(); } catch { return Response.json({ error: 'bad json' }, { status: 400 }); }

  if (body?.task === 'claims') {
    const sentences: string[] = (Array.isArray(body.sentences) ? body.sentences : []).slice(0, 80).map((s: unknown) => str(s, 500));
    if (!sentences.length) return Response.json({ claims: [] });
    const out = await askJson(CLAIMS_SYS, sentences.map((s, i) => `${i}. ${s}`).join('\n'));
    if (!out) return Response.json({ error: 'busy' }, { status: 503 });
    const claims = (Array.isArray((out as any).claims) ? (out as any).claims : [])
      .map((c: any) => ({ i: Number(c?.i), claim: str(c?.claim, 300), query: str(c?.query, 200) }))
      .filter((c: any) => Number.isInteger(c.i) && c.i >= 0 && c.i < sentences.length && c.claim.split(' ').length >= 4 && c.query.length > 10)
      .filter((c: any, k: number, a: any[]) => a.findIndex(x => x.i === c.i) === k)
      .slice(0, 4);
    return Response.json({ claims });
  }

  if (body?.task === 'judge') {
    const claim = str(body.claim, 300);
    const papers: { title: string; abstract: string }[] = (Array.isArray(body.papers) ? body.papers : []).slice(0, 8)
      .map((p: any) => ({ title: str(p?.title, 300), abstract: str(p?.abstract, 1800) }));
    if (!claim || !papers.length) return Response.json({ papers: [] });
    const user = `Claim: ${claim}\n\n` + papers.map((p, n) => `[${n}] ${p.title}\n${p.abstract}`).join('\n\n');
    const out = await askJson(JUDGE_SYS, user, { totalMs: 25000 });
    if (!out) return Response.json({ error: 'busy' }, { status: 503 });
    const read = (Array.isArray((out as any).papers) ? (out as any).papers : []).map((p: any) => {
      const n = Number(p?.n);
      if (!Number.isInteger(n) || n < 0 || n >= papers.length) return null;
      let stance = ['supports', 'contradicts', 'related'].includes(p?.stance) ? p.stance : 'related';
      const strength = Math.max(0, Math.min(1, Number(p?.strength) || 0));
      let quote = str(p?.quote, 500);
      // the quote must really be in that abstract; if not, the reading doesn't count
      if (!quote || !norm(papers[n].abstract).includes(norm(quote).slice(0, 200))) { quote = ''; stance = 'related'; }
      return { n, stance, strength, quote };
    }).filter(Boolean);
    return Response.json({ papers: read });
  }

  return Response.json({ error: 'unknown task' }, { status: 400 });
}
