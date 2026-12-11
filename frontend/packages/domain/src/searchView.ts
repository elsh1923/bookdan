// Small pure rules behind the guest search screens (results list, map), kept here so they can be tested without React Native.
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
