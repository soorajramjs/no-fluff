/* Small localStorage helpers: per-visitor conveniences only (theme, streak, cached checks). */
export const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem('bsf.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem('bsf.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const day = (offset = 0) => new Date(Date.now() - offset * 864e5).toISOString().slice(0, 10);
export function streakNow() {
  const s = store.get('streak', { last: null as string | null, n: 0 });
  return s.last === day() || s.last === day(1) ? s.n : 0;
}
export function bumpStreak() {
  const s = store.get('streak', { last: null as string | null, n: 0 });
  if (s.last === day()) return s.n;
  s.n = s.last === day(1) ? s.n + 1 : 1; s.last = day(); store.set('streak', s);
  window.dispatchEvent(new Event('bsf-streak'));
  return s.n;
}
export const dayNum = () => Math.floor(Date.now() / 864e5);
export function seeded(seed: number) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
export function pick<T>(arr: T[], n: number, seed: number): T[] {
  const r = seeded(seed), a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n);
}
