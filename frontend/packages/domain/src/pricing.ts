// Stay pricing in integer santim. The server is the source of truth for the final
// quote; this is used by the mock and to sanity-check what the server returns.

export const VAT_PERCENT = 15;

export interface StayPrice {
  subtotal_santim: number;
  vat_santim: number;
  total_santim: number;
}

export function priceStay(nightlySantim: number, nights: number): StayPrice {
  const subtotal = nightlySantim * nights;
  // Round half up on whole santim; never floats in storage.
  const vat = Math.round((subtotal * VAT_PERCENT) / 100);
  return { subtotal_santim: subtotal, vat_santim: vat, total_santim: subtotal + vat };
}

/** A night of a quote: its date and the price of one room that night. */
export interface PricedNight {
  night: string;
  price_santim: number;
}

/** The parts of a quote the price lines need. Older servers send no night_prices: then every night costs nightly_santim. */
export interface NightlyQuote {
  nightly_santim: number;
  nights: number;
  rooms: number;
  night_prices?: PricedNight[];
}

/** The price of one room on each night of the quote, in order. */
export function quoteNightPrices(q: NightlyQuote): number[] {
  if (q.night_prices && q.night_prices.length === q.nights) return q.night_prices.map((n) => n.price_santim);
  return Array.from({ length: q.nights }, () => q.nightly_santim);
}

/** The room charge of a quote before any coupon or member discount: every night's price times the rooms. Whole santim, exactly what
 *  the server multiplies, so the lines always add up to its subtotal. */
export function roomCharge(q: NightlyQuote): number {
  return quoteNightPrices(q).reduce((sum, p) => sum + p, 0) * q.rooms;
}

/** A run of consecutive nights at the same price: from (first night), to (last night), how many nights and the price of one room. */
export interface NightRun {
  from: string;
  to: string;
  nights: number;
  price_santim: number;
}

/** Groups the nights of a quote into runs of consecutive nights that cost the same, for a short per-night breakdown. */
export function nightRuns(nights: PricedNight[]): NightRun[] {
  const out: NightRun[] = [];
  for (const n of nights) {
    const last = out[out.length - 1];
    if (last && last.price_santim === n.price_santim) {
      last.to = n.night;
      last.nights += 1;
    } else out.push({ from: n.night, to: n.night, nights: 1, price_santim: n.price_santim });
  }
  return out;
}

/** mm:ss for the hold countdown. */
export function formatCountdown(ms: number): string {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/** Ethiopian mobile numbers: +2519XXXXXXXX or +2517XXXXXXXX. Accepts 09…/07…/9…/+251… input. */
export function normalizeEthiopianPhone(input: string): string | null {
  const digits = input.replace(/[\s()-]/g, '');
  const m = digits.match(/^(?:\+?251|0)?([79]\d{8})$/);
  return m ? `+251${m[1]}` : null;
}
