/* The app's only server code: open a public link (LinkedIn post or article) and return its main text.
   Runs as a Vercel function on the free tier. No API keys. */
import { lookup } from 'node:dns/promises';
import net from 'node:net';

export const runtime = 'nodejs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const JUNK = /sign in|cookie|privacy policy|join now|agree & join|user agreement/i;

function isPrivate(ip: string) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  const v = ip.toLowerCase();
  return v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:127.') || v === '::';
}
async function isPublicHost(host: string) {
  try { const all = await lookup(host, { all: true }); return all.length > 0 && all.every(a => !isPrivate(a.address)); }
  catch { return false; }
}

const decode = (t: string) => t
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));
function clean(t: string) {
  return decode(t.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\r\f\v]+/g, ' ').replace(/\n\s*/g, '\n').trim();
}
function meta(page: string, name: string) {
  const n = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = page.match(new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]+content=["']([^"']*)`, 'i'))
    || page.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${n}["']`, 'i'));
  return m ? clean(m[1]) : '';
}
function jsonldBodies(page: string) {
  const out: string[] = [];
  for (const m of page.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown; try { data = JSON.parse(m[1].trim()); } catch { continue; }
    const stack: unknown[] = [data];
    while (stack.length) {
      const d = stack.pop();
      if (Array.isArray(d)) stack.push(...d);
      else if (d && typeof d === 'object') {
        for (const k of ['articleBody', 'text', 'description']) {
          const v = (d as Record<string, unknown>)[k];
          if (typeof v === 'string' && v.length > 120) out.push(clean(v));
        }
        stack.push(...Object.values(d as object).filter(v => v && typeof v === 'object'));
      }
    }
  }
  return out;
}
function extract(host: string, page: string) {
  let title = meta(page, 'og:title');
  if (!title) { const t = page.match(/<title[^>]*>([\s\S]*?)<\/title>/i); title = t ? clean(t[1]) : ''; }
  const candidates: string[] = [];
  if (host.includes('linkedin.com')) {
    // public post pages carry the post text in a "commentary" block
    for (const m of page.matchAll(/data-test-id=["']main-feed-activity-card__commentary["'][^>]*>([\s\S]*?)<\/p>/gi)) candidates.push(clean(m[1]));
  }
  candidates.push(...jsonldBodies(page));
  const art = page.match(/<article[\s\S]*?<\/article>/i);
  let scope = art ? art[0] : page;
  for (const tag of ['script', 'style', 'nav', 'header', 'footer', 'aside', 'form']) scope = scope.replace(new RegExp(`<${tag}[\\s\\S]*?</${tag}>`, 'gi'), ' ');
  const paras = [...scope.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map(m => clean(m[1])).filter(p => p.length > 60 && !JUNK.test(p));
  if (paras.length) candidates.push(paras.join('\n\n'));
  candidates.push(meta(page, 'og:description') || meta(page, 'description'));
  const text = candidates.filter(Boolean).sort((a, b) => b.length - a.length)[0] || '';
  return { title, text: text.slice(0, 12000) };
}

export async function GET(req: Request) {
  const url = new URL(req.url).searchParams.get('url')?.trim() || '';
  const fail = (status: number, error: string) => Response.json({ error }, { status });
  let target: URL;
  try { target = new URL(url); } catch { return fail(400, 'Please paste a full link starting with https://'); }
  if (!/^https?:$/.test(target.protocol)) return fail(400, 'Please paste a public http(s) link.');
  try {
    let current = target, res: Response | null = null;
    for (let hop = 0; hop < 5; hop++) {             // follow redirects ourselves so every hop is checked
      if (!(await isPublicHost(current.hostname))) return fail(400, 'Please paste a public link.');
      res = await fetch(current, { headers: { 'User-Agent': UA, 'Accept-Language': 'en' }, redirect: 'manual', signal: AbortSignal.timeout(12000) });
      const loc = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && loc) { current = new URL(loc, current); continue; }
      break;
    }
    if (!res || !res.ok) return fail(502, `Couldn't open that link (status ${res?.status}). Paste the text instead.`);
    const buf = new Uint8Array(await res.arrayBuffer()).slice(0, 3_000_000);
    let page: string;
    try { page = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { page = new TextDecoder('windows-1252').decode(buf); }
    const { title, text } = extract(current.hostname, page);
    if (text.length < 40) return fail(422, "Couldn't read the text on that page. It may need a login. Paste the text instead.");
    return Response.json({ title, text, source: target.hostname }, { headers: { 'Cache-Control': 'public, s-maxage=86400' } });
  } catch {
    return fail(502, "Couldn't open that link. Paste the text instead.");
  }
}
