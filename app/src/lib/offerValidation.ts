export type ChargeResult = { ok: true; charge: number | null } | { ok: false };

/** Optional charge per player: empty or 0 = no charge, 0 to 100 euro with at most 2 decimals. Comma allowed. */
export function parseCharge(text: string): ChargeResult {
  const value = text.trim();
  if (value === '') return { ok: true, charge: null };
  if (!/^\d{1,3}([.,]\d{1,2})?$/.test(value)) return { ok: false };
  const number = Number(value.replace(',', '.'));
  if (number > 100) return { ok: false };
  return { ok: true, charge: number === 0 ? null : number };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** True when `date` (YYYY-MM-DD) is before today on the device. */
export function isPastDay(date: string, now: Date = new Date()): boolean {
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return date < today;
}
