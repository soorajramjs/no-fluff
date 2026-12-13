// Server-only helper for the Inference Switchboard (one endpoint in front of several free AI providers).
// The switchboard holds the provider keys; this app only needs:
//   SWITCHBOARD_URL  e.g. https://inference-switchboard.vercel.app/v1
//   SWITCHBOARD_KEY  this app's key (made with `npm run new-app-key -- no-fluff 300` in the switchboard)
// Without them, /api/ai answers 501 and the browser falls back to the small in-browser reader.

const base = () => (process.env.SWITCHBOARD_URL ?? '').replace(/\/$/, '');
const key = () => process.env.SWITCHBOARD_KEY ?? '';

let busyUntil = 0; // after a 503 (every free provider full), stop asking for a minute

export const aiConfigured = () => !!base() && !!key();
export const aiAvailable = () => aiConfigured() && Date.now() >= busyUntil;

/** Ask the json lane for one JSON object. Returns null when busy, misconfigured or out of time. */
export async function askJson(system: string, user: string, opts: { totalMs?: number; cacheSecs?: number } = {}): Promise<unknown | null> {
  if (!aiAvailable()) return null;
  const deadline = Date.now() + (opts.totalMs ?? 20000);
  for (let attempt = 0; attempt < 2; attempt++) {
    const left = deadline - Date.now();
    if (left < 2500) return null;
    try {
      const res = await fetch(`${base()}/chat/completions`, {
        method: 'POST',
        signal: AbortSignal.timeout(left),
        headers: {
          Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json',
          // same post, same answer: reuse it for a week instead of spending a call
          'x-switchboard-cache': String(opts.cacheSecs ?? 7 * 86400),
        },
        body: JSON.stringify({
          model: 'json',
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
          response_format: { type: 'json_object' },
          temperature: 0, // the same claim should get the same reading
          max_tokens: 1800, // some free models think before answering
        }),
      });
      if (res.status === 503) { busyUntil = Date.now() + 60_000; return null; }
      if (res.status === 401 || res.status === 403) { console.warn('[no-fluff] switchboard rejected SWITCHBOARD_KEY'); return null; }
      if (!res.ok) continue;
      const data = await res.json();
      const choice = data?.choices?.[0];
      if (choice?.finish_reason === 'length') continue;
      const raw: string = choice?.message?.content ?? '';
      const m = raw.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
      return JSON.parse(m ? m[1] : raw);
    } catch { /* timeout, network or broken JSON: try once more */ }
  }
  return null;
}
