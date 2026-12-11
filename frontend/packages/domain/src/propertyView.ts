// Pure rules behind the guest's hotel page, kept here so they can be tested without React Native.
import type { RoomType } from './schemas';

type FitRoom = Pick<RoomType, 'rooms_left' | 'capacity'>;

/** The party can stay in this room type: enough rooms free for every night, and enough beds across the rooms asked for. */
export function roomFits(room: FitRoom, roomCount: number, guests: number): boolean {
  return room.rooms_left >= roomCount && room.capacity * roomCount >= guests;
}

/** This room type has rooms free, but even the rooms asked for together sleep fewer than the party. */
export function roomTooSmall(room: FitRoom, roomCount: number, guests: number): boolean {
  return room.capacity * roomCount < guests;
}

export type StickyAction =
  | { kind: 'none' } // no room fits the party: the button is disabled
  | { kind: 'checkout'; roomId: string } // one room type, one way to book it: straight to checkout
  | { kind: 'scroll'; roomId: string | null }; // choices to make: scroll to that room's card (null: to the rooms section)

/** The cheapest room type that fits the party (the price the sticky footer shows), or null when none does. */
export function cheapestFitting<R extends FitRoom & Pick<RoomType, 'price_santim'>>(rooms: R[], roomCount: number, guests: number): R | null {
  return rooms.filter((r) => roomFits(r, roomCount, guests)).reduce<R | null>((best, r) => (best && best.price_santim <= r.price_santim ? best : r), null);
}

/** What the sticky "Select room" button does. It goes straight to checkout only when there is nothing to choose: one room type that
 *  fits, with a single way to book it. Breakfast or non-refundable options, or several room types, need the guest's choice first. */
export function stickyAction(rooms: (FitRoom & Pick<RoomType, 'id' | 'options'>)[], roomCount: number, guests: number): StickyAction {
  const fitting = rooms.filter((r) => roomFits(r, roomCount, guests));
  if (!fitting.length) return { kind: 'none' };
  if (rooms.length === 1 && (fitting[0].options?.length ?? 0) <= 1) return { kind: 'checkout', roomId: fitting[0].id };
  return { kind: 'scroll', roomId: fitting.length === 1 ? fitting[0].id : null };
}

// Room features are typed by the hotel in the partner or admin portal ("Private bathroom, TV"). Common ones are known so they can be
// shown in Amharic too; anything else is shown as the hotel wrote it.
const ROOM_AMENITY_ALIASES: Record<string, string> = {
  'private bathroom': 'private_bathroom',
  'private bath': 'private_bathroom',
  'ensuite': 'private_bathroom',
  'en-suite bathroom': 'private_bathroom',
  'shared bathroom': 'shared_bathroom',
  'tv': 'tv',
  'television': 'tv',
  'flat-screen tv': 'tv',
  'satellite tv': 'tv',
  'wifi': 'wifi',
  'wi-fi': 'wifi',
  'free wifi': 'wifi',
  'free wi-fi': 'wifi',
  'air conditioning': 'ac',
  'ac': 'ac',
  'a/c': 'ac',
  'hot water': 'hot_water',
  'balcony': 'balcony',
  'minibar': 'minibar',
  'mini bar': 'minibar',
  'fridge': 'fridge',
  'refrigerator': 'fridge',
  'desk': 'desk',
  'work desk': 'desk',
  'wardrobe': 'wardrobe',
  'closet': 'wardrobe',
  'safe': 'safe',
  'in-room safe': 'safe',
  'kettle': 'kettle',
  'tea and coffee': 'kettle',
  'tea & coffee': 'kettle',
  'bathtub': 'bathtub',
  'bath tub': 'bathtub',
  'shower': 'shower',
  'hair dryer': 'hair_dryer',
  'hairdryer': 'hair_dryer',
  'telephone': 'phone',
  'phone': 'phone',
  'city view': 'city_view',
  'lake view': 'lake_view',
  'garden view': 'garden_view',
  'mountain view': 'mountain_view',
  'king bed': 'king_bed',
  'queen bed': 'queen_bed',
  'double bed': 'double_bed',
  'twin beds': 'twin_beds',
  'sofa': 'sofa',
  'kitchenette': 'kitchenette',
  'heating': 'heating',
  'fan': 'fan',
  'ceiling fan': 'fan',
  'toiletries': 'toiletries',
  'free toiletries': 'toiletries',
  'room service': 'room_service',
};

/** The translation key (under room_amenity.) of a room feature the hotel typed, or null for one that is not known. */
export function roomAmenityKey(raw: string): string | null {
  const k = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  return ROOM_AMENITY_ALIASES[k] ?? null;
}

/** The keys roomAmenityKey can return: each needs a room_amenity.<key> string in every language. */
export const ROOM_AMENITY_KEYS = [...new Set(Object.values(ROOM_AMENITY_ALIASES))];
