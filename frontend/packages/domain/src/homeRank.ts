import { ALL_AMENITIES, type Amenity } from './schemas.ts';

/** Stable pseudo-random value in [0,1) per (id, seed), so a refetch does not reshuffle a list but a new seed does. */
export function hashUnit(id: string, seed: number): number {
  let x = Math.floor(seed * 2 ** 31) | 0;
  for (let i = 0; i < id.length; i++) x = Math.imul(x ^ id.charCodeAt(i), 2654435761);
  return ((x ^ (x >>> 15)) >>> 0) / 2 ** 32;
}

/** The fields of a search result that decide where it sits on Home. */
export interface HomeRankable {
  id: string;
  available: boolean;
  badge: 'verified' | 'none';
  rating: number | null;
  review_count: number;
  reply_minutes: number | null;
}

/**
 * Orders hotels for Home, quality first: open before sold out, verified before not, higher rating (to one decimal, then more reviews),
 * faster replies (a known reply time before none). Only hotels equal on all of that are shuffled by the seed, so pulling to refresh
 * rotates peers without burying the best hotels.
 */
export function rankForHome<T extends HomeRankable>(items: readonly T[], seed: number): T[] {
  const keyed = items.map((item) => ({ item, tie: hashUnit(item.id, seed) }));
  keyed.sort((a, b) => compareForHome(a.item, b.item) || a.tie - b.tie || (a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0));
  return keyed.map((k) => k.item);
}

function compareForHome(a: HomeRankable, b: HomeRankable): number {
  if (a.available !== b.available) return a.available ? -1 : 1;
  const av = a.badge === 'verified', bv = b.badge === 'verified';
  if (av !== bv) return av ? -1 : 1;
  // Ratings within the same tenth count as equal, and then the one with more reviews goes first. No rating sorts last.
  const ar = a.rating == null ? -1 : Math.round(a.rating * 10), br = b.rating == null ? -1 : Math.round(b.rating * 10);
  if (ar !== br) return br - ar;
  if (a.review_count !== b.review_count) return b.review_count - a.review_count;
  if (a.reply_minutes !== b.reply_minutes) {
    if (a.reply_minutes == null) return 1;
    if (b.reply_minutes == null) return -1;
    return a.reply_minutes - b.reply_minutes;
  }
  return 0;
}

/** Reads amenity filters from a link such as `?amenities=pay_at_hotel,wifi`: unknown names are dropped, and each one is kept once. */
export function amenitiesFromParam(value: string | string[] | undefined): Amenity[] {
  const raw = (Array.isArray(value) ? value.join(',') : value ?? '').split(',').map((s) => s.trim());
  return ALL_AMENITIES.filter((a) => raw.includes(a));
}
