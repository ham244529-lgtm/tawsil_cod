/** Money helpers — MAD only. Wassel records/reconciles; it holds no funds. */

export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** 518 -> "518 MAD", 1234.5 -> "1 234,50 MAD" (fr-MA style, no Intl dependency). */
export function formatMAD(n: number | null | undefined): string {
  const v = round2(Number(n) || 0);
  const neg = v < 0;
  const abs = Math.abs(v);
  const int = Math.floor(abs);
  const cents = Math.round((abs - int) * 100);
  const grouped = String(int).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const frac = cents ? `,${String(cents).padStart(2, '0')}` : '';
  return `${neg ? '-' : ''}${grouped}${frac} MAD`;
}

/** Parse user cash input: accepts "269", "269,50", "269.50", spaces. NaN if invalid. */
export function parseMAD(input: string): number {
  const s = String(input || '').trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  return round2(Number(s));
}

/** Cash to hand back = collected - commission/fees. Never negative in UI. */
export function toReturn(collected: number, commission: number): number {
  return round2((Number(collected) || 0) - (Number(commission) || 0));
}
