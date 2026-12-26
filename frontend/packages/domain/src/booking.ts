import { holdRemainingMs } from './dates.ts';
import type { Booking, BookingStatus } from './schemas';

const ACTIVE_TAB_STATUSES = new Set<BookingStatus>([
  'HELD',
  'PAID_AWAITING_HOTEL',
  'CONFIRMED',
  'CHECKED_IN',
  'NEEDS_RELOCATION',
]);

export type BookingTabIndicator = 'none' | 'active' | 'held';

/**
 * Returns whether the Bookings tab should stay plain ('none'), show an active booking dot ('active'),
 * or show a brighter hold-timer dot ('held') when a HELD booking still has time left on the server clock.
 */
export function bookingTabIndicator(
  bookings: readonly Pick<Booking, 'status' | 'hold_expires_at' | 'server_time'>[],
  elapsedSinceResponseMs = 0,
): BookingTabIndicator {
  let hasActive = false;
  for (const b of bookings) {
    if (!ACTIVE_TAB_STATUSES.has(b.status)) continue;
    if (b.status === 'HELD' && b.hold_expires_at && holdRemainingMs(b.hold_expires_at, b.server_time, elapsedSinceResponseMs) > 0) {
      return 'held';
    }
    hasActive = true;
  }
  return hasActive ? 'active' : 'none';
}

type StateOf = Pick<Booking, 'status' | 'payment'>;

/** The guest has started paying and the result has not come back yet. */
export function isPaymentInFlight(b: StateOf): boolean {
  return b.status === 'HELD' && b.payment === 'pending';
}

/**
 * After the app was closed mid-payment, should we take the guest back to this booking on the next launch?
 * Yes while the payment is unresolved or the hotel has not answered yet. Anything settled stays quiet.
 */
export function shouldResumeOnLaunch(b: StateOf): boolean {
  return isPaymentInFlight(b) || b.status === 'PAID_AWAITING_HOTEL';
}

/** Statuses the booking screen keeps polling on: it can still change without the guest doing anything. */
export function isStillChanging(b: StateOf & { pending_date_change?: unknown }): boolean {
  return b.status === 'HELD' || b.status === 'PAID_AWAITING_HOTEL' || !!b.pending_date_change; // a change of dates waits for its payment
}

/** How many unpaid holds one guest may have at once, as the server enforces it (backend `maxUnpaidHolds`). */
export const MAX_UNPAID_HOLDS = 2;

/**
 * How long a HELD booking has left to be paid, from the server's clock (expiry - server_time - time since that answer), or null when it is
 * not waiting for payment (another status, or no expiry). 0 means the time is up and the server is about to expire it.
 */
export function heldTimeLeftMs(b: Pick<Booking, 'status' | 'hold_expires_at' | 'server_time'>, elapsedSinceResponseMs: number): number | null {
  if (b.status !== 'HELD' || !b.hold_expires_at) return null;
  return holdRemainingMs(b.hold_expires_at, b.server_time, elapsedSinceResponseMs);
}

/** How long the new nights of a pending date change stay held, from the server's clock like the hold itself; null with no pending change. */
export function pendingChangeLeftMs(b: Pick<Booking, 'server_time'> & { pending_date_change: { expires_at: string } | null }, elapsedSinceResponseMs: number): number | null {
  if (!b.pending_date_change) return null;
  return holdRemainingMs(b.pending_date_change.expires_at, b.server_time, elapsedSinceResponseMs);
}

export const REVIEW_PHOTO_MAX = 3;
export const CHAT_MAX_LENGTH = 500;
/** The states after the hotel said yes: the chat with it can be opened (the server says whether it can still be written in). */
const CHAT_STATUSES = ['CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'NEEDS_RELOCATION', 'DISPUTED'];

export function hasChat(b: { status: string; unread_messages: number }): boolean {
  return CHAT_STATUSES.includes(b.status) || b.unread_messages > 0;
}
