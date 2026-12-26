import { z } from 'zod';

export const CurrencySchema = z.enum(['ETB', 'USD', 'EUR']);

export const MoneySchema = z.object({
  amount_santim: z.number().int(),
  currency: CurrencySchema,
});

export const BookingStatusSchema = z.enum([
  'HELD', 'PAID_AWAITING_HOTEL', 'CONFIRMED', 'CHECKED_IN',
  'COMPLETED', 'EXPIRED', 'DECLINED_REFUNDED', 'CANCELLED_REFUNDED',
  'NO_SHOW', 'NEEDS_RELOCATION', 'DISPUTED',
]);

export const PropertyTypeSchema = z.enum(['hotel', 'guesthouse', 'lodge', 'resort']);

export const AmenitySchema = z.enum(['generator', 'hot_water', 'wifi', 'parking', 'pay_at_hotel', 'ac', 'pool', 'restaurant', 'gym', 'spa', 'airport_shuttle', 'laundry', 'front_desk_24h', 'water_tank']);
export const ALL_AMENITIES = AmenitySchema.options;

// The server can learn a new kind of stay or a new facility before an installed app does. The app must still show the hotel, so what it
// does not know becomes "other" (type) or is left out (facility) instead of rejecting the whole answer.
const ShownTypeSchema = z.enum([...PropertyTypeSchema.options, 'other']).catch('other');
const KnownAmenitiesSchema = z.array(z.string()).transform((list) => list.filter((a): a is z.infer<typeof AmenitySchema> => (ALL_AMENITIES as readonly string[]).includes(a)));

/** A well-known place and how far it is from a hotel, in metres. */
export const PlaceRefSchema = z.object({ name: z.string(), name_am: z.string().optional(), distance_m: z.number().int() });

/** A stay a sold-out hotel can still offer: nearby dates, or part of the stay. The price is per night for the first night; the quote gives the exact total. */
export const AltWindowSchema = z.object({
  check_in: z.string(),
  check_out: z.string(),
  nights: z.number().int(),
  from_price_santim: z.number().int(),
  currency: CurrencySchema,
});
export type AltWindow = z.infer<typeof AltWindowSchema>;

export const SearchItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  area: z.string(),
  city: z.string(),
  type: ShownTypeSchema,
  badge: z.enum(['verified', 'none']),
  from_price_santim: z.number().int(),
  currency: CurrencySchema,
  available: z.boolean(),
  amenities: KnownAmenitiesSchema,
  rating: z.number().nullable(),
  review_count: z.number().int(),
  photo_url: z.string().nullable(),
  accent: z.string().optional(), // placeholder colour while photos load
  lat: z.number(),
  lng: z.number(),
  /** Rooms still free of the cheapest room type that fits the party (0 when none): "Only 2 left". */
  rooms_left: z.number().int().default(0),
  /** Distance from the point the guest searched around, when the search had one. */
  distance_m: z.number().int().nullable().default(null),
  /** The closest well-known place, for the card ("1.4 km to Bole Airport"). */
  landmark: PlaceRefSchema.nullable().default(null),
  /** Some room here can be booked with breakfast / a cheaper non-refundable rate is offered. */
  breakfast: z.boolean().default(false),
  nonrefundable: z.boolean().default(false),
  /** How many minutes the hotel usually takes to answer a request (null until it has answered a few). */
  reply_minutes: z.number().int().nullable().default(null),
  /** Only in the "other dates" list: stays this hotel can still sell when it is full for the whole stay asked for. */
  windows: z.array(AltWindowSchema).default([]),
});

/** One place suggestion as the guest types: a landmark, area or city to search for, or a hotel to open. */
export const SuggestionSchema = z.object({
  kind: z.enum(['landmark', 'area', 'city', 'hotel']),
  text: z.string(),
  text_am: z.string().optional(),
  subtitle: z.string().default(''),
  property_id: z.string().optional(),
});
export type Suggestion = z.infer<typeof SuggestionSchema>;
export const SuggestResponseSchema = z.object({ items: z.array(SuggestionSchema), server_time: z.string() });

export const SearchSortSchema = z.enum(['recommended', 'price_asc', 'price_desc', 'rating', 'distance']);
export type SearchSort = z.infer<typeof SearchSortSchema>;

export const SearchResponseSchema = z.object({
  items: z.array(SearchItemSchema),
  next_cursor: z.string().nullable(),
  /** How many hotels match the filters (all pages), the cheapest and dearest night among hotels with a room, and the count behind each filter. */
  total: z.number().int().optional(),
  price_min_santim: z.number().int().default(0),
  price_max_santim: z.number().int().default(0),
  facets: z.object({
    types: z.record(z.number().int()).default({}),
    amenities: z.record(z.number().int()).default({}),
    /** Hotels in each neighbourhood, and within each distance (in km) of their city's centre. Older servers send neither. */
    areas: z.record(z.number().int()).default({}),
    center: z.record(z.number().int()).default({}),
  }).default({ types: {}, amenities: {}, areas: {}, center: {} }),
  /** Hotels that are full for the dates asked but have rooms on nearby dates, each with the stays it can sell (first page only). */
  other_dates: z.array(SearchItemSchema).default([]),
  server_time: z.string(),
});

/** The ways to book a room: room only or with breakfast, with free cancellation or non-refundable (cheaper). */
export const MealSchema = z.enum(['room_only', 'breakfast']);
export type Meal = z.infer<typeof MealSchema>;
/** One way to book a room: price_santim per night (the average when nights cost different amounts) and stay_santim, the exact price of
 *  one room for the whole stay (each night priced on its own). Older answers have no stay_santim. */
export const RoomOptionSchema = z.object({ meal: MealSchema, refundable: z.boolean(), price_santim: z.number().int(), stay_santim: z.number().int().optional() });
export type RoomOption = z.infer<typeof RoomOptionSchema>;

export const RoomTypeSchema = z.object({
  id: z.string(),
  name: z.string(),
  capacity: z.number().int(),
  price_santim: z.number().int(),
  currency: CurrencySchema,
  amenities: z.array(z.string()),
  rooms_left: z.number().int(),
  /** The nights of this stay do not all cost the same (weekend, season or day prices): price_santim is then an average. */
  stay_rates_vary: z.boolean().default(false),
  /** What this room offers, each with its price per night. Always has the plain room first. */
  options: z.array(RoomOptionSchema).default([]),
  /** This room's own pictures (full size), cover first, and the first one small for the card. */
  photos: z.array(z.string()).default([]),
  photo_thumb: z.string().nullable().default(null),
});

export const ReviewSchema = z.object({
  id: z.string(),
  author: z.string(),
  rating: z.number(),
  text: z.string(),
  date: z.string(),
  /** The review comes from a guest whose stay was booked and finished on BOOKADDIS. */
  verified: z.boolean().default(true),
  /** Guests' own photos that support has approved. */
  photos: z.array(z.object({ url: z.string(), thumb: z.string() })).default([]),
  /** The hotel's public answer, if it wrote one. */
  reply: z.object({ text: z.string(), date: z.string() }).nullable().default(null),
});

/** The numbers above a hotel's reviews. distribution[0] counts one-star reviews and distribution[4] five-star reviews. */
export const RatingSummarySchema = z.object({
  average: z.number().nullable(),
  count: z.number().int(),
  distribution: z.array(z.number().int()).length(5),
  categories: z.object({
    cleanliness: z.number().nullable(),
    location: z.number().nullable(),
    staff: z.number().nullable(),
    value: z.number().nullable(),
  }),
});
export type RatingSummary = z.infer<typeof RatingSummarySchema>;

export const PropertyDetailSchema = z.object({
  property: SearchItemSchema.extend({
    description: z.string(),
    phone: z.string(),
    address: z.string(),
    house_rules: z.array(z.string()),
    photos: z.array(z.string()),
    /** When guests may arrive and must leave (HH:MM, Addis Ababa time). */
    check_in_time: z.string().default('14:00'),
    check_out_time: z.string().default('12:00'),
    /** The description in Amharic, and how to find the hotel in words (English and Amharic). Empty when the hotel wrote none. */
    description_am: z.string().default(''),
    directions: z.string().default(''),
    directions_am: z.string().default(''),
  }),
  room_types: z.array(RoomTypeSchema),
  reviews: z.array(ReviewSchema),
  rating_summary: RatingSummarySchema.default({ average: null, count: 0, distribution: [0, 0, 0, 0, 0], categories: { cleanliness: null, location: null, staff: null, value: null } }),
  /** Landmarks within 5 km, closest first. */
  nearby: z.array(PlaceRefSchema).default([]),
  server_time: z.string(),
});

export type BookingStatus = z.infer<typeof BookingStatusSchema>;
export type SearchItem = z.infer<typeof SearchItemSchema>;
export type SearchResponse = z.infer<typeof SearchResponseSchema>;
export type RoomType = z.infer<typeof RoomTypeSchema>;
export type Review = z.infer<typeof ReviewSchema>;
export type PropertyDetail = z.infer<typeof PropertyDetailSchema>;
export type Amenity = z.infer<typeof AmenitySchema>;
export type PropertyType = z.infer<typeof PropertyTypeSchema>;

export const PaymentMethodSchema = z.enum(['telebirr', 'chapa', 'pay_at_hotel']);

/** Where a night's price came from: a price for that date (override), a season, the weekend price or the base price. */
export const NightSourceSchema = z.enum(['base', 'weekend', 'season', 'override']);
export const QuoteNightSchema = z.object({ night: z.string(), price_santim: z.number().int(), source: NightSourceSchema.or(z.literal('')).default('base') });
export type QuoteNight = z.infer<typeof QuoteNightSchema>;

export const QuoteSchema = z.object({
  id: z.string(),
  property_id: z.string(),
  property_name: z.string(),
  room_type_id: z.string(),
  room_name: z.string(),
  check_in: z.string(),
  check_out: z.string(),
  nights: z.number().int(),
  guests: z.number().int(),
  /** How many rooms of this type the guest is booking. Prices below are for all of them. */
  rooms: z.number().int().min(1).default(1),
  /** How many of this room type could still be booked for these dates when the quote was made. */
  rooms_available: z.number().int().default(1),
  /** The price of one room for the first night (see night_prices when nights cost different amounts). */
  nightly_santim: z.number().int(),
  /** Rooms plus the service charge, before VAT. */
  subtotal_santim: z.number().int(),
  /** The service charge on its own (already inside subtotal_santim). Older servers do not send it: 0. */
  service_santim: z.number().int().default(0),
  vat_santim: z.number().int(),
  total_santim: z.number().int(),
  currency: CurrencySchema,
  pay_at_hotel: z.boolean(),
  /** The room option chosen, the coupon applied, how much it took off the total (VAT included), and the total without it. */
  meal: MealSchema.default('room_only'),
  refundable: z.boolean().default(true),
  coupon_code: z.string().nullable().default(null),
  discount_santim: z.number().int().default(0),
  list_total_santim: z.number().int().default(0),
  /** How many of the guests are children (the rest are adults). */
  children: z.number().int().default(0),
  /** The hotel's first photo (small), null when it has none; and the check-in and check-out times (Addis Ababa time). */
  photo_url: z.string().nullable().default(null),
  check_in_time: z.string().default('14:00'),
  check_out_time: z.string().default('12:00'),
  /** The member tier that gave the discount (null when a coupon or nothing applied). */
  member_tier: z.string().nullable().default(null),
  /** The price of one room on each night, in order (the night's rate, any holiday boost and the room option). Their sum times rooms is
   *  the room charge before a coupon or member discount. rates_vary is true when the nights do not all cost the same. Older servers send
   *  neither: then every night costs nightly_santim. */
  night_prices: z.array(QuoteNightSchema).default([]),
  rates_vary: z.boolean().default(false),
  server_time: z.string(),
});

export const PaymentProgressSchema = z.enum(['none', 'pending', 'failed']);

/** A change of dates that waits for the payment of the difference: the new dates, what to pay, until when, and the page to pay on. */
export const PendingDateChangeSchema = z.object({
  check_in: z.string(),
  check_out: z.string(),
  new_total_santim: z.number().int(),
  pay_now_santim: z.number().int(),
  expires_at: z.string(),
  payment: z.object({ id: z.string(), status: z.string(), payment_url: z.string() }).nullable().default(null),
});
export type PendingDateChange = z.infer<typeof PendingDateChangeSchema>;

/** What moving a booking to other dates would do (the answer of POST /bookings/{id}/change-dates/quote). */
export const DateChangeQuoteSchema = z.object({
  kind: z.enum(['same_price', 'refund', 'pay', 'reprice']),
  check_in: z.string(),
  check_out: z.string(),
  nights: z.number().int(),
  currency: CurrencySchema,
  old_total_santim: z.number().int(),
  new_total_santim: z.number().int(),
  difference_santim: z.number().int(),
  pay_now_santim: z.number().int().default(0),
  refund_now_santim: z.number().int().default(0),
  old_balance_due_santim: z.number().int().default(0),
  new_balance_due_santim: z.number().int().default(0),
  difference_at_hotel: z.boolean().default(false),
});
export type DateChangeQuote = z.infer<typeof DateChangeQuoteSchema>;

export const BookingSchema = z.object({
  id: z.string(),
  reference: z.string(),
  status: BookingStatusSchema,
  property_id: z.string(),
  property_name: z.string(),
  property_phone: z.string(),
  address: z.string(),
  room_name: z.string(),
  check_in: z.string(),
  check_out: z.string(),
  nights: z.number().int(),
  guests: z.number().int(),
  rooms: z.number().int().min(1).default(1),
  guest_name: z.string(),
  total_santim: z.number().int(),
  currency: CurrencySchema,
  payment_method: PaymentMethodSchema.nullable(),
  pay_at_hotel: z.boolean(),
  payment: PaymentProgressSchema, // none, pending (waiting for the gateway), failed (try again while held)
  hold_expires_at: z.string().nullable(),
  /** The server says whether the guest can cancel now, what they would get back, and until when a confirmed booking is refunded in full. */
  can_cancel: z.boolean().default(false),
  refund_if_cancelled_santim: z.number().int().default(0),
  full_refund_until: z.string().nullable().default(null),
  /** What a cancellation refunded (0 when it came too late for a refund); null if the booking was not cancelled. */
  refund_santim: z.number().int().nullable().default(null),
  /** Whether the guest may review this stay now (after check-out), and the review they wrote. */
  can_review: z.boolean().default(false),
  review: z.object({
    rating: z.number().int(),
    text: z.string(),
    hotel_reply: z.object({ text: z.string(), date: z.string() }).nullable().default(null),
    /** The guest's own photos: waiting for a check, shown (then with addresses) or not accepted. */
    photos: z.array(z.object({ id: z.string(), status: z.enum(['pending', 'approved', 'rejected']), url: z.string().nullable(), thumb: z.string().nullable() })).default([]),
  }).nullable().default(null),
  /** Whether the guest may open a dispute now (once per booking; from the start of the stay to 14 days after check-out), and their dispute, if any. */
  can_dispute: z.boolean().default(false),
  dispute_ticket_id: z.string().nullable().default(null),
  /** Whether the guest may move the booking to other dates now (once, at the same price), and the dates it first had. */
  can_change_dates: z.boolean().default(false),
  /** A change of dates waiting for the payment of the difference (single-booking view only). */
  pending_date_change: PendingDateChangeSchema.nullable().default(null),
  /** The part of the payment already returned while the booking stands (a dispute settled in part, or a goodwill credit). */
  partially_refunded_santim: z.number().int().default(0),
  /** A payment that arrived after the hold had ended: the room was released, so this much goes back. 0 otherwise. */
  late_refund_santim: z.number().int().default(0),
  /** The request was declined because the hotel did not answer in time. */
  hotel_did_not_answer: z.boolean().default(false),
  cancelled_by_hotel: z.boolean().default(false),
  /** The guest gave up this unpaid hold themselves (status EXPIRED, like one that timed out). */
  released: z.boolean().default(false),
  /** The last change of dates was not paid in time, so the booking kept its dates. */
  date_change_expired: z.boolean().default(false),
  original_check_in: z.string().nullable().default(null),
  original_check_out: z.string().nullable().default(null),
  /** The hotel's check-in and check-out times (HH:MM). */
  check_in_time: z.string().default('14:00'),
  check_out_time: z.string().default('12:00'),
  /** What happened to the booking and when (single-booking view only). */
  timeline: z.array(z.object({ status: BookingStatusSchema, at: z.string() })).default([]),
  /** The room option booked, and the coupon used (the discount is paid online only). */
  meal: MealSchema.default('room_only'),
  refundable: z.boolean().default(true),
  coupon_code: z.string().nullable().default(null),
  discount_santim: z.number().int().default(0),
  children: z.number().int().default(0),
  /** What the guest asked the hotel for, and whether the person staying booked it for someone else (with a phone number to reach them). */
  special_requests: z.string().nullable().default(null),
  booked_for_other: z.boolean().default(false),
  guest_phone: z.string().nullable().default(null),
  /** Messages from the hotel that the guest has not opened. */
  unread_messages: z.number().int().default(0),
  server_time: z.string(),
});

/** The chat of one booking between the guest and the hotel, oldest first. can_send is false before the hotel accepts and after it closes. */
export const ChatSchema = z.object({
  can_send: z.boolean(),
  messages: z.array(z.object({ from_hotel: z.boolean(), body: z.string(), created_at: z.string() })),
  server_time: z.string(),
});
export type Chat = z.infer<typeof ChatSchema>;
export type ChatMessage = Chat['messages'][number];

/** The optional sub-ratings a guest can give with their stars. */
export interface ReviewInput {
  rating: number;
  text: string;
  cleanliness?: number;
  location?: number;
  staff?: number;
  value?: number;
}

/** What the app opens to take the payment: an in-app browser at payment_url, which returns by deep link. */
export const PaymentSessionSchema = z.object({
  id: z.string(),
  booking_id: z.string(),
  method: PaymentMethodSchema,
  payment_url: z.string(),
});

export type PaymentSession = z.infer<typeof PaymentSessionSchema>;
export type PaymentProgress = z.infer<typeof PaymentProgressSchema>;
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;
export type Quote = z.infer<typeof QuoteSchema>;
export type Booking = z.infer<typeof BookingSchema>;

export const VoucherSchema = z.object({
  booking_id: z.string(),
  reference: z.string(),
  token: z.string(), // signed QR text (see voucher.ts)
  pin: z.string().regex(/^[0-9]{4}$/),
  expires_at: z.string(),
  property_id: z.string(),
  property_name: z.string(),
  property_phone: z.string(),
  address: z.string(),
  lat: z.number(),
  lng: z.number(),
  check_in: z.string(),
  check_out: z.string(),
  nights: z.number().int(),
  guests: z.number().int(),
  rooms: z.number().int().min(1).default(1),
  guest_name: z.string(),
  balance_due_santim: z.number().int(), // what is still owed at the hotel
  currency: CurrencySchema,
  server_time: z.string(),
});

export type Voucher = z.infer<typeof VoucherSchema>;

/** Support: a guest writes to the platform and support answers. One ticket is one conversation, optionally about a booking. */
/** relocation: opened by BOOKADDIS when the hotel cannot host the guest (the guest answers in it but cannot open one). */
export const SupportKindSchema = z.enum(['question', 'problem', 'dispute', 'relocation']);
export const SupportStatusSchema = z.enum(['open', 'answered', 'closed']);
export const SupportMessageSchema = z.object({
  from_staff: z.boolean(),
  /** Who wrote it: the guest, the hotel (a statement in a dispute) or BOOKADDIS support. */
  role: z.enum(['guest', 'hotel', 'support']).default('guest'),
  author: z.string(),
  body: z.string(),
  created_at: z.string(),
});
export const SupportTicketSchema = z.object({
  id: z.string(),
  kind: SupportKindSchema,
  subject: z.string(),
  status: SupportStatusSchema,
  booking_id: z.string().nullable(),
  booking_code: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  preview: z.string().optional(),
  /** Disputes: why it was opened, and how it ended (rejected, refunded_hotel_pays, refunded_platform_pays, withdrawn). */
  reason: z.string().nullable().optional(),
  outcome: z.string().nullable().optional(),
  messages: z.array(SupportMessageSchema).optional(),
});
export const SupportTicketListSchema = z.object({ tickets: z.array(SupportTicketSchema) });
export const SupportTicketDetailSchema = z.object({ ticket: SupportTicketSchema });
export const SupportTicketCreatedSchema = z.object({ id: z.string() });

export const DISPUTE_REASONS = ['not_as_described', 'refused_entry', 'charged_wrong', 'no_show_wrong', 'other'] as const;
export type DisputeReason = (typeof DISPUTE_REASONS)[number];

export type SupportKind = z.infer<typeof SupportKindSchema>;
export type SupportMessage = z.infer<typeof SupportMessageSchema>;
export type SupportTicket = z.infer<typeof SupportTicketSchema>;
/** What a guest can start: dispute is raised from a booking (not here). */
export interface NewSupportTicket {
  kind: 'question' | 'problem';
  subject: string;
  message: string;
  booking_id?: string;
  /** Hotel staff only: which of their hotels a general question is about (a question about a booking takes the booking's hotel). Guests do not send it. */
  property_id?: string;
}

/** The display exchange rates: ETB for one unit of each display currency. A stale rate is ignored by the apps (ETB only); an unknown currency code is ignored too. */
export const RatesSchema = z.object({
  base: z.literal('ETB'),
  rates: z.array(z.object({ currency: z.string(), birr_per_unit: z.number().positive(), updated_at: z.string(), stale: z.boolean() })),
  server_time: z.string(),
});
export type Rates = z.infer<typeof RatesSchema>;

/** What the server tells an app when it opens: the oldest build it still serves (empty = any) and where to download a newer one. */
export const AppConfigSchema = z.object({ app: z.string(), min_version: z.string(), download_url: z.string() });
export type AppConfig = z.infer<typeof AppConfigSchema>;

/** The sign-in methods on a guest's account (one email and one phone at most). phone_available is false when the server cannot text a code (email-only launch). */
export const MyIdentitiesSchema = z.object({
  email: z.string().nullable(),
  phone: z.string().nullable(),
  phone_available: z.boolean(),
  /** Set on the answer to confirming a code: true when another account of the same person was merged into this one. */
  merged: z.boolean().optional(),
  /** The account can also sign in with a password / with Google. google_available is false when the server has Google sign-in off. */
  has_password: z.boolean().default(false),
  google_linked: z.boolean().default(false),
  google_available: z.boolean().default(false),
});
export type MyIdentities = z.infer<typeof MyIdentitiesSchema>;

/** The guest's member level: the tier held (null before the first finished stay), hotels stayed at, and what is next. */
export const LoyaltySchema = z.object({
  tier: z.string().nullable(),
  hotels: z.number().int(),
  discount_bps: z.number().int(),
  next_tier: z.string().nullable(),
  hotels_to_next: z.number().int(),
  server_time: z.string(),
});
export type Loyalty = z.infer<typeof LoyaltySchema>;
