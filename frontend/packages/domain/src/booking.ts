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
