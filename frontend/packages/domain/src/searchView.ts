// Small pure rules behind the guest search screens (results list, map), kept here so they can be tested without React Native.
import { addDays, nightsBetween } from './dates.ts';
import type { SearchItem } from './schemas';

/** The hotels that get a price pin on the map: a known position, a room free for the stay, and a real price.
 *  Sold-out hotels and those without a price would show a misleading "ETB 0" or a price that cannot be booked. */
export function mapPinItems<T extends Pick<SearchItem, 'lat' | 'lng' | 'available' | 'from_price_santim'>>(items: T[]): T[] {
  return items.filter((i) => !!i.lat && !!i.lng && i.available && i.from_price_santim > 0);
}

/** The route params of a search as Results got them (all strings, any may be missing). */
export interface SearchRouteParams {
  q?: string;
  in?: string;
  out?: string;
  guests?: string;
  adults?: string;
  children?: string;
  rooms?: string;
}

const count = (v: string | undefined, min: number): number | null => {
  const n = Math.floor(Number(v));
  return v !== undefined && v !== '' && Number.isFinite(n) && n >= min ? n : null;
};

/** The params to open the Search screen with the current search already filled in (place, dates, rooms, adults, children).
 *  Older links carry only `guests` (adults + children): the adults are then what is left after the children, at least one per room. */
export function searchEditParams(p: SearchRouteParams): Required<SearchRouteParams> {
  const rooms = count(p.rooms, 1) ?? 1;
  const children = count(p.children, 0) ?? 0;
  const guests = count(p.guests, 1);
  const adults = Math.max(count(p.adults, 1) ?? (guests !== null ? guests - children : 2), rooms, 1);
  return {
    q: p.q ?? '',
    in: p.in ?? '',
    out: p.out ?? '',
    guests: String(adults + children),
    adults: String(adults),
    children: String(children),
    rooms: String(rooms),
  };
}

/**
 * The limits of one search and booking, the same as the date picker and counters. maxNights, maxRooms and maxGuests are the server's own;
 * the adult and child counters stop well inside maxGuests. What a guest can really get is still the rooms a hotel has free.
 */
export const SEARCH_LIMITS = { maxNights: 365, maxAdvanceDays: 365, maxRooms: 100, maxAdults: 200, maxChildren: 100, maxGuests: 500 } as const;

/** A room count from a link or a route param: a whole number from 1 to the limit. */
export function clampRooms(v: string | number | undefined): number {
  return Math.min(SEARCH_LIMITS.maxRooms, Math.max(1, Math.floor(Number(v)) || 1));
}

/** The most rooms one booking can ask for when this many are free. */
export function maxBookableRooms(roomsAvailable: number): number {
  return Math.min(SEARCH_LIMITS.maxRooms, roomsAvailable);
}

/**
 * Whether a day of the calendar can be tapped, given what is chosen so far. A stay starts today or later and at most maxAdvanceDays
 * ahead; while the check-out is being picked, later days are open too (a tap too far out is shortened to maxNights).
 */
export function canPickDay(day: string, start: string | null, end: string | null, today: string): boolean {
  if (day < today) return false;
  return day <= addDays(today, SEARCH_LIMITS.maxAdvanceDays) || (!!start && !end && day > start);
}

/**
 * The stay after a tap on a day: tap the check-in day, then the check-out day. A tap on a day before (or on) the check-in, or after both
 * are chosen, starts again. A stay longer than maxNights is cut to it (tooLong). Null when the day cannot be tapped.
 */
export function pickStay(start: string | null, end: string | null, tapped: string, today: string, maxNights: number = SEARCH_LIMITS.maxNights):
  { start: string; end: string | null; tooLong: boolean } | null {
  if (!canPickDay(tapped, start, end, today)) return null;
  if (!start || end || tapped <= start) {
    return tapped <= addDays(today, SEARCH_LIMITS.maxAdvanceDays) ? { start: tapped, end: null, tooLong: false } : null;
  }
  if (nightsBetween(start, tapped) > maxNights) return { start, end: addDays(start, maxNights), tooLong: true };
  return { start, end: tapped, tooLong: false };
}

/** The months the calendar shows: from this month to the last day a stay can start, further while a long check-out is being picked. */
export function calendarMonths(start: string | null, end: string | null, today: string, maxNights: number = SEARCH_LIMITS.maxNights):
  { year: number; month: number }[] {
  let last = addDays(today, SEARCH_LIMITS.maxAdvanceDays);
  const reach = end ?? (start ? addDays(start, maxNights) : null);
  if (reach && reach > last) last = reach;
  const [ty, tm] = today.split('-').map(Number);
  const [ly, lm] = last.split('-').map(Number);
  return Array.from({ length: (ly - ty) * 12 + lm - tm + 1 }, (_, i) => ({ year: ty + Math.floor((tm - 1 + i) / 12), month: ((tm - 1 + i) % 12) + 1 }));
}

const isIsoDate = (v: string | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && addDays(v, 0) === v;

export interface SearchInitial { q: string; checkIn: string; checkOut: string; adults: number; children: number; rooms: number }

/** What the Search screen starts with when it is opened with route params (from Results or a hotel page), checked so a bad or old link
 *  cannot set a past check-in, a check-out before it, a stay over the limit, or counts the counters could never reach.
 *  Without params it is tonight for one night, two adults, one room. */
export function searchInitial(p: SearchRouteParams, today: string): SearchInitial {
  // Rooms are capped first, so "at least one adult per room" works from the capped number.
  const e = searchEditParams({ ...p, rooms: String(Math.min(count(p.rooms, 1) ?? 1, SEARCH_LIMITS.maxRooms)) });
  const checkIn = isIsoDate(p.in) && p.in >= today ? p.in : today;
  const out = isIsoDate(p.out) ? p.out : '';
  const nights = out ? nightsBetween(checkIn, out) : 0;
  const checkOut = nights >= 1 && nights <= SEARCH_LIMITS.maxNights ? out : addDays(checkIn, 1);
  const rooms = Math.min(Number(e.rooms), SEARCH_LIMITS.maxRooms);
  const adults = Math.min(Math.max(Number(e.adults), rooms), SEARCH_LIMITS.maxAdults);
  const children = Math.min(Number(e.children), SEARCH_LIMITS.maxChildren);
  return { q: e.q, checkIn, checkOut, adults, children, rooms };
}

/** What the map page told the app: a hotel was tapped, the map is showing, or it could not load (offline when the phone says so). */
export type MapMessage = { kind: 'pick'; id: string } | { kind: 'ready' } | { kind: 'error'; offline: boolean };

/** Reads a message posted by the map page; anything else (another frame, a malformed string) gives null. */
export function parseMapMessage(raw: unknown): MapMessage | null {
  let m: unknown;
  try {
    m = JSON.parse(String(raw));
  } catch {
    return null;
  }
  if (!m || typeof m !== 'object') return null;
  const o = m as { type?: unknown; id?: unknown; online?: unknown };
  if (o.type === 'ready') return { kind: 'ready' };
  if (o.type === 'error') return { kind: 'error', offline: o.online === false };
  if (typeof o.id === 'string' && o.id) return { kind: 'pick', id: o.id };
  return null;
}
