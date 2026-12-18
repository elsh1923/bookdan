import { z } from 'zod';
import { addDays } from './dates.ts';
import { BookingGuestSchema } from './guestIdentity.ts';
import { BookingStatusSchema, CurrencySchema, MealSchema } from './schemas.ts';

/** Reasons a hotel can give when declining. The server stores the code; the app translates it. */
export const DeclineReasonSchema = z.enum(['fully_booked', 'room_unavailable', 'maintenance', 'other']);
export type DeclineReason = z.infer<typeof DeclineReasonSchema>;
export const DECLINE_REASONS = DeclineReasonSchema.options;

/** A booking as the hotel sees it: the stay, and the guest's profile. No payment details and no full ID number. */
export const PartnerBookingSchema = z.object({
  id: z.string(),
  reference: z.string(),
  status: BookingStatusSchema,
  guest_name: z.string(),
  /** The guest's profile as it was when they requested the room, including the masked ID. */
  guest: BookingGuestSchema,
  /** Present only when the account works for several hotels: which one this booking is for. */
  property_name: z.string().optional(),
  room_name: z.string(),
  check_in: z.string(),
  check_out: z.string(),
  nights: z.number().int(),
  guests: z.number().int(),
  rooms: z.number().int().min(1).default(1),
  total_santim: z.number().int(),
  currency: CurrencySchema,
  paid_at: z.string().nullable(),
  /** Until when the hotel may answer. After this the guest is refunded automatically. */
  hotel_deadline_at: z.string().nullable(),
  decline_reason: z.string().nullable(), // a DeclineReason, or 'no_response' when the deadline was missed
  /** When the guest arrived (set by check-in). */
  checked_in_at: z.string().nullable().default(null),
  /** What the guest still pays at the hotel: the whole total for a pay-at-hotel booking, otherwise 0. */
  balance_due_santim: z.number().int().default(0),
  /** The room option the guest booked: serve breakfast when it is 'breakfast'; a non-refundable booking is not refunded on cancelling. */
  meal: MealSchema.default('room_only'),
  refundable: z.boolean().default(true),
  /** Who is travelling and what they asked for. For a booking made for someone else, guest_name is the person staying and guest_phone reaches them. */
  children: z.number().int().default(0),
  special_requests: z.string().default(''),
  booked_for_other: z.boolean().default(false),
  guest_phone: z.string().default(''),
  /** For a confirmed booking: from when the hotel may mark the guest as a no-show (see noShowOpensAtMs). Null for any other status. */
  no_show_from: z.string().nullable().default(null),
  server_time: z.string(),
});

export const PartnerBookingListSchema = z.object({
  property: z.object({ id: z.string(), name: z.string() }),
  /** How many hotels the signed-in person works at (their bookings are listed together). */
  hotel_count: z.number().int().default(1),
  items: z.array(PartnerBookingSchema),
  /** Set when there are older bookings after this page: pass it back as ?cursor=. The client below follows it. */
  next_cursor: z.string().nullable().optional(),
  server_time: z.string(),
});

/** One booking's share of a hotel's earnings. Amounts are santim: what the guest paid, BookDan's fee, VAT on the fee, and what the hotel receives. */
export const EarningLineSchema = z.object({
  booking_id: z.string(),
  reference: z.string(),
  guest_name: z.string(),
  check_in: z.string(),
  check_out: z.string(),
  status: z.string(),
  gross_santim: z.number().int(),
  /** The part of the price BookDan paid with a coupon (0 when none). */
  discount_santim: z.number().int().default(0),
  commission_santim: z.number().int(),
  vat_santim: z.number().int(),
  net_santim: z.number().int(),
  /** True once the guest has checked in or the stay is over: the money is payable. */
  ready: z.boolean(),
  /** Waiting for a new hotel or a dispute: not payable until it is settled. */
  held: z.boolean().default(false),
  /** online, or pay_at_hotel: the guest paid the hotel (collected_santim) and the hotel owes BookDan the fee (a negative net). */
  method: z.enum(['online', 'pay_at_hotel']).default('online'),
  collected_santim: z.number().int().default(0),
});

export const PayoutLineSchema = z.object({
  id: z.string(),
  amount_santim: z.number().int(),
  method: z.string(),
  reference: z.string(),
  note: z.string().optional(),
  paid_at: z.string(),
});

export const HotelEarningsSchema = z.object({
  id: z.string(),
  name: z.string(),
  currency: CurrencySchema,
  /** Payable now (checked in or stay over), not payable yet (stay still to come), already paid, and what BookDan owes the hotel today. */
  ready_santim: z.number().int(),
  upcoming_santim: z.number().int(),
  /** Waiting for a new hotel or a dispute. */
  held_santim: z.number().int().default(0),
  paid_santim: z.number().int(),
  to_pay_santim: z.number().int(),
  /** Paid back to BookDan (commission on pay-at-hotel stays), and what the hotel still owes BookDan when that commission is more than BookDan owes it. */
  received_santim: z.number().int().default(0),
  owes_santim: z.number().int().default(0),
  last_paid_at: z.string().nullable(),
  items: z.array(EarningLineSchema),
  payouts: z.array(PayoutLineSchema),
});

export const EarningsSchema = z.object({ hotels: z.array(HotelEarningsSchema), server_time: z.string() });
export type EarningLine = z.infer<typeof EarningLineSchema>;
export type PayoutLine = z.infer<typeof PayoutLineSchema>;
export type HotelEarnings = z.infer<typeof HotelEarningsSchema>;
export type Earnings = z.infer<typeof EarningsSchema>;

/** One night of one room type on the hotel's chart. booked = rooms of guests who booked in the app, held = being paid for right now, blocked = the hotel's own walk-ins and blocks. */
export const ChartNightSchema = z.object({
  date: z.string(),
  capacity: z.number().int(),
  booked: z.number().int(),
  held: z.number().int(),
  blocked: z.number().int(),
  free: z.number().int(),
});
export const ChartRoomSchema = z.object({ id: z.string(), name: z.string(), total_rooms: z.number().int(), nights: z.array(ChartNightSchema) });
export const HotelRefSchema = z.object({ id: z.string(), name: z.string() });
export const RoomsChartSchema = z.object({
  hotels: z.array(HotelRefSchema),
  property: HotelRefSchema,
  from: z.string(),
  days: z.number().int(),
  rooms: z.array(ChartRoomSchema),
  server_time: z.string(),
});
export type ChartNight = z.infer<typeof ChartNightSchema>;
export type ChartRoom = z.infer<typeof ChartRoomSchema>;
export type RoomsChart = z.infer<typeof RoomsChartSchema>;

/** A walk-in guest the hotel recorded, or rooms it blocked (repairs, an event). Both take rooms out of sale until given back. */
export const RoomBlockSchema = z.object({
  id: z.string(),
  kind: z.enum(['walk_in', 'block']),
  room_type_id: z.string(),
  room_name: z.string(),
  check_in: z.string(),
  check_out: z.string(),
  rooms: z.number().int(),
  guest_name: z.string(),
  guest_phone: z.string(),
  note: z.string(),
});
export const RoomBlockListSchema = z.object({ blocks: z.array(RoomBlockSchema), server_time: z.string() });
export type RoomBlock = z.infer<typeof RoomBlockSchema>;
export interface NewRoomBlock {
  property_id?: string;
  room_type_id: string;
  check_in: string;
  /** The morning the rooms are free again (the last night is the day before). */
  check_out: string;
  rooms: number;
  kind: 'walk_in' | 'block';
  guest_name?: string;
  guest_phone?: string;
  note?: string;
}

/**
 * The earliest moment a guest who has not come may be marked a no-show (Addis Ababa time): on the check-in day, four hours after the hotel's
 * check-in time but never before 18:00, and at the latest when that day ends. A guest can still arrive in the evening, so an earlier mark
 * would take their room and keep their money on a guess. The server decides with the same rule (noShowOpensAt in maintenance.go) and sends it
 * as no_show_from; this is for the demo and for a booking that came without it.
 */
export function noShowOpensAtMs(checkIn: string, checkInTime = '14:00'): number {
  const [h, m] = checkInTime.split(':').map(Number);
  const after = (Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : 14 * 60) + 4 * 60;
  const minutes = Math.min(Math.max(after, 18 * 60), 24 * 60);
  return Date.parse(`${checkIn}T00:00:00Z`) - 3 * 3_600_000 + minutes * 60_000;
}

/** When the hotel may mark this booking's guest a no-show, in ms: the server's no_show_from, else the rule's own answer for a 14:00 check-in. */
const noShowFromMs = (b: Pick<PartnerBooking, 'check_in' | 'no_show_from'>): number => {
  const sent = b.no_show_from ? Date.parse(b.no_show_from) : NaN;
  return Number.isFinite(sent) ? sent : noShowOpensAtMs(b.check_in);
};

/** True when a hotel may mark a confirmed booking as a no-show: not on the check-in morning, but from no_show_from, or on any later day. */
export const canMarkNoShow = (b: Pick<PartnerBooking, 'status' | 'check_in' | 'no_show_from'>, nowMs: number = Date.now()): boolean =>
  b.status === 'CONFIRMED' && nowMs >= noShowFromMs(b);

/** The hour the hotel may mark a no-show from on the check-in day, as HH:MM in Addis Ababa, for saying so to the hotel. */
export function noShowFromLabel(b: Pick<PartnerBooking, 'check_in' | 'no_show_from'>): string {
  const t = new Date(noShowFromMs(b) + 3 * 3_600_000);
  return `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
}

/** What a check-in lookup found: ready to check in, or why not. */
export const CHECKIN_STATES = ['ready', 'checked_in', 'too_early', 'ended', 'cancelled', 'waiting', 'disputed', 'not_ready'] as const;
export const CheckinLookupSchema = z.object({
  state: z.enum(CHECKIN_STATES),
  booking: PartnerBookingSchema,
  server_time: z.string(),
});
export type CheckinState = (typeof CHECKIN_STATES)[number];
export type CheckinLookup = z.infer<typeof CheckinLookupSchema>;
/** Look a booking up from the guest's voucher QR code, or from the booking reference and the 4-digit PIN. */
export type CheckinQuery = { token: string } | { reference: string; pin: string };

export type PartnerBooking = z.infer<typeof PartnerBookingSchema>;
export type PartnerBookingList = z.infer<typeof PartnerBookingListSchema>;

/** A booking the hotel still has to answer. */
export const isAwaitingAnswer = (b: Pick<PartnerBooking, 'status'>): boolean => b.status === 'PAID_AWAITING_HOTEL';

/**
 * Inbox order: bookings waiting for an answer first, the one closest to its deadline at the top,
 * then everything else by check-in date.
 */
export function sortInbox<T extends Pick<PartnerBooking, 'status' | 'hotel_deadline_at' | 'check_in'>>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aw = isAwaitingAnswer(a);
    const bw = isAwaitingAnswer(b);
    if (aw !== bw) return aw ? -1 : 1;
    if (aw && bw) return (a.hotel_deadline_at ?? '').localeCompare(b.hotel_deadline_at ?? '');
    return a.check_in.localeCompare(b.check_in);
  });
}

/** Reasons a hotel gives when it cancels a confirmed booking or reports that it cannot host the guest. */
export const HotelProblemReasonSchema = z.enum(['overbooked', 'maintenance', 'emergency', 'other']);
export type HotelProblemReason = z.infer<typeof HotelProblemReasonSchema>;
export const HOTEL_PROBLEM_REASONS = HotelProblemReasonSchema.options;

/** A guest's dispute as the hotel sees it: the reason, what the guest said and what the hotel said. Never what support wrote. */
export const HotelDisputeSchema = z.object({
  dispute: z.object({
    ticket_id: z.string(),
    status: z.enum(['open', 'answered', 'closed']),
    reason: z.string(),
    messages: z.array(z.object({ role: z.enum(['guest', 'hotel', 'support']), author: z.string(), body: z.string(), created_at: z.string() })),
  }),
});
export type HotelDispute = z.infer<typeof HotelDisputeSchema>['dispute'];

/** A review of one of the owner's hotels, with the hotel's reply if it wrote one. */
export const PartnerReviewSchema = z.object({
  id: z.string(),
  hotel: z.string(),
  author: z.string(),
  rating: z.number().int(),
  text: z.string(),
  date: z.string(),
  booking_code: z.string(),
  reply: z.object({ text: z.string(), date: z.string() }).nullable(),
});
export const PartnerReviewListSchema = z.object({ reviews: z.array(PartnerReviewSchema) });
export type PartnerReview = z.infer<typeof PartnerReviewSchema>;

/**
 * The optional alerts a person at a hotel can choose about: guests cancelling or moving their dates, disputes, and (owners) new reviews. New booking requests are not
 * on the list: they always reach the people on duty.
 */
export const ALERT_KINDS = ['changes', 'disputes', 'reviews'] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];
export const AlertPrefsSchema = z.object({
  hotels: z.array(z.object({
    property_id: z.string(),
    hotel: z.string(),
    role: z.string(),
    /** The person's main alerts switch and shift (set by the hotel's owner). */
    alerts_on: z.boolean(),
    /** The optional kinds this person switched off. */
    muted_kinds: z.array(z.string()),
    /** The optional kinds this person can choose about at this hotel. */
    available_kinds: z.array(z.string()),
  })),
  server_time: z.string(),
});
export type HotelAlertPrefs = z.infer<typeof AlertPrefsSchema>['hotels'][number];

/** One month's statement for a hotel: the stays that ended in it, the payouts and receipts, and the balance at the start and the end. */
export const StatementLineSchema = z.object({
  date: z.string(),
  reference: z.string(),
  guest_name: z.string(),
  nights: z.number().int(),
  method: z.enum(['online', 'pay_at_hotel']),
  status: z.string(),
  gross_santim: z.number().int(),
  discount_santim: z.number().int(),
  commission_santim: z.number().int(),
  vat_santim: z.number().int(),
  net_santim: z.number().int(),
});
const MoneyMoveSchema = z.object({ date: z.string(), amount_santim: z.number().int(), reference: z.string() });
export const StatementSchema = z.object({
  property_id: z.string(),
  hotel: z.string(),
  month: z.string(),
  from: z.string(),
  to: z.string(),
  currency: CurrencySchema,
  opening_santim: z.number().int(),
  closing_santim: z.number().int(),
  online_gross_santim: z.number().int(),
  online_commission_santim: z.number().int(),
  online_vat_santim: z.number().int(),
  online_hotel_share_santim: z.number().int(),
  pay_at_hotel_collected_santim: z.number().int(),
  pay_at_hotel_commission_santim: z.number().int(),
  pay_at_hotel_vat_santim: z.number().int(),
  paid_santim: z.number().int(),
  received_santim: z.number().int(),
  lines: z.array(StatementLineSchema),
  payouts: z.array(MoneyMoveSchema),
  receipts: z.array(MoneyMoveSchema),
});
export const StatementListSchema = z.object({ statements: z.array(StatementSchema) });
export type Statement = z.infer<typeof StatementSchema>;
export type StatementLine = z.infer<typeof StatementLineSchema>;

/** The quick filters on the hotel's booking list. "Awaiting answer" is not one of them: it is always pinned above the list. */
export const INBOX_FILTERS = ['all', 'arriving', 'inhouse', 'attention', 'past'] as const;
export type InboxFilter = (typeof INBOX_FILTERS)[number];

/** Statuses that need a person to act soon: a dispute freezes the payout, and a guest who needs a new hotel is stranded. */
const ATTENTION_STATUSES = ['DISPUTED', 'NEEDS_RELOCATION'];
/** Statuses of a booking that is over, one way or another. */
const PAST_STATUSES = ['COMPLETED', 'CANCELLED_REFUNDED', 'DECLINED_REFUNDED', 'NO_SHOW', 'EXPIRED'];

/** Whether a booking belongs under a quick filter. `today` is the Addis Ababa date. */
export function matchesInboxFilter(b: Pick<PartnerBooking, 'status' | 'check_in'>, filter: InboxFilter, today: string): boolean {
  switch (filter) {
    case 'all': return true;
    case 'arriving': return b.status === 'CONFIRMED' && b.check_in === today;
    case 'inhouse': return b.status === 'CHECKED_IN';
    case 'attention': return ATTENTION_STATUSES.includes(b.status);
    case 'past': return PAST_STATUSES.includes(b.status);
  }
}

const simple = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const compact = (s: string) => simple(s).replace(/[^\p{L}\p{N}]/gu, '');

/**
 * Whether a booking matches what the hotel typed: part of the name of the person staying, of the guest who booked it, or of the
 * booking reference (with or without "BD-" and the dash). Every word typed has to match somewhere; an empty search matches everything.
 */
export function matchesInboxSearch(b: Pick<PartnerBooking, 'guest_name' | 'reference' | 'guest'>, query: string): boolean {
  const words = simple(query).split(' ').filter(Boolean);
  if (words.length === 0) return true;
  const names = simple(`${b.guest_name} ${b.guest.full_name}`);
  const ref = compact(b.reference);
  return words.every((w) => names.includes(w) || (compact(w) !== '' && ref.includes(compact(w))));
}

/** How loudly a booking's status badge should speak. A dispute freezes money, and a relocation is an emergency for a guest. */
export function statusBadge(status: PartnerBooking['status']): { tone: 'success' | 'warning' | 'danger' | 'neutral'; icon: string } {
  switch (status) {
    case 'CONFIRMED':
    case 'CHECKED_IN':
    case 'COMPLETED': return { tone: 'success', icon: '✓' };
    case 'NEEDS_RELOCATION': return { tone: 'danger', icon: '‼' };
    case 'DISPUTED': return { tone: 'warning', icon: '⚠' };
    case 'NO_SHOW': return { tone: 'warning', icon: '⊘' };
    case 'DECLINED_REFUNDED':
    case 'CANCELLED_REFUNDED': return { tone: 'neutral', icon: '↩' };
    default: return { tone: 'neutral', icon: '✕' };
  }
}

/** Whether a status needs the hotel's attention soon, so its row gets a coloured edge in the list. */
export const needsAttention = (status: PartnerBooking['status']): boolean => ATTENTION_STATUSES.includes(status);

// ---- the rooms chart: paging, and how long a walk-in or block may be

/** The longest a walk-in or block can be: the server's maxBlockNights, the same as the longest guest stay. */
export const MAX_BLOCK_NIGHTS = 365;
/** The most days one rooms-chart request returns (the server's maxChartDays). */
export const MAX_CHART_DAYS = 31;
/** How many days the chart shows at a time. */
export const CHART_PAGE_DAYS = 14;
/** How far ahead the chart can be paged: BookDan sells (and keeps rooms for) one year ahead. */
const CHART_AHEAD_DAYS = 365;

/** The number of nights typed in a field: digits only, 1 to MAX_BLOCK_NIGHTS (a bigger number is cut to the longest), or null while it is empty or zero. */
export function nightsFromText(text: string): number | null {
  const digits = text.replace(/[^0-9]/g, '');
  if (digits === '') return null;
  const n = Math.min(MAX_BLOCK_NIGHTS, parseInt(digits, 10));
  return n >= 1 ? n : null;
}

/** The first night of the chart page before (dir -1) or after (dir 1) the one starting at `from`. Never earlier than today. */
export function chartPageFrom(today: string, from: string, days: number, dir: 1 | -1): string {
  const next = addDays(from, dir * days);
  return next < today ? today : next;
}

/** Whether there is a page before (never before today) or after (never beyond a year ahead) the one starting at `from`. */
export function canPageChart(today: string, from: string, days: number, dir: 1 | -1): boolean {
  return dir === -1 ? from > today : addDays(from, days) < addDays(today, CHART_AHEAD_DAYS);
}

/** A range of nights cut into the pieces the server will return: [{from, days}] with no piece longer than maxDays. */
export function chartChunks(from: string, nights: number, maxDays: number = MAX_CHART_DAYS): { from: string; days: number }[] {
  const out: { from: string; days: number }[] = [];
  for (let done = 0; done < nights; done += maxDays) out.push({ from: addDays(from, done), days: Math.min(maxDays, nights - done) });
  return out;
}

/** The fewest free rooms on any of these nights (null with no nights): how many rooms can be taken for the whole stay. */
export function minFreeRooms(nights: Pick<ChartNight, 'free'>[]): number | null {
  return nights.length === 0 ? null : Math.min(...nights.map((n) => n.free));
}
