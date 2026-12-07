import { formatEthiopian, formatMoney, isoToEthiopian, type Currency } from '@bookdan/domain';
import type { Language } from '@bookdan/i18n';

// Prices are shown as stored. USD/EUR display (M) will use server-provided rates,
// never a rate hard-coded in the app, so only ETB renders for now.
export function price(santim: number, currency: Currency = 'ETB'): string {
  // A real minus sign: a hyphen is easy to miss next to a number.
  return santim < 0 ? `−${formatMoney({ amount_santim: -santim, currency })}` : formatMoney({ amount_santim: santim, currency });
}

export function shortDate(iso: string, months: string[]): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${months[m - 1]} ${d}`;
}

/** "2026-12" → "Dec 2026". */
export function monthLabel(ym: string, months: string[]): string {
  const [y, m] = ym.split('-').map(Number);
  return `${months[m - 1]} ${y}`;
}

/** Ethiopian-calendar line, shown when the language is Amharic. */
export function ethiopianLine(iso: string, lang: Language): string | null {
  if (lang !== 'am') return null;
  return formatEthiopian(isoToEthiopian(iso), 'am');
}
