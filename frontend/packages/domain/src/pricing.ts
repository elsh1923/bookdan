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

/** How many nights cost each price, cheapest first: the short breakdown of a long stay, where listing every run would be pages long. */
export function nightPriceTotals(nights: PricedNight[]): { price_santim: number; nights: number }[] {
  const count = new Map<number, number>();
  for (const n of nights) count.set(n.price_santim, (count.get(n.price_santim) ?? 0) + 1);
  return [...count].sort((a, b) => a[0] - b[0]).map(([price_santim, nights]) => ({ price_santim, nights }));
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

/** The parts of a quote the price lines need, beyond the nights. */
export interface PricedQuote extends NightlyQuote {
  subtotal_santim: number; // rooms after any discount + service charge, before VAT
  service_santim?: number;
  vat_santim: number;
  total_santim: number;
  discount_santim?: number; // what a coupon or member discount took off the total (VAT included); 0 when none applied
}

/** The checkout's price lines. rooms - discount + service + vat is always total. */
export interface QuoteLines {
  rooms_santim: number; // the room charge before the discount
  discount_santim: number; // what the discount took off the room charge (before VAT); 0 when none
  service_santim: number;
  vat_santim: number;
  total_santim: number;
}

/**
 * Splits a quote into the lines the guest sees. The server's subtotal holds the rooms (after the discount) and the service charge, so the
 * service charge is taken out first. A discount is shown only when the server says one applied: an older server that sends no per-night
 * prices must never make the nights look dearer than the rooms and so invent a discount.
 */
export function quoteLines(q: PricedQuote): QuoteLines {
  const service = Math.max(0, q.service_santim ?? 0);
  const rooms = q.subtotal_santim - service;
  const discount = (q.discount_santim ?? 0) > 0 ? Math.max(0, roomCharge(q) - rooms) : 0;
  return { rooms_santim: rooms + discount, discount_santim: discount, service_santim: service, vat_santim: q.vat_santim, total_santim: q.total_santim };
}
