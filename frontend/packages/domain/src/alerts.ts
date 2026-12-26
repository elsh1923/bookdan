// Will this phone actually ring when a booking arrives? Budget Android phones silence background apps to
// save battery, so the partner app shows a checklist. This is the pure decision; the app gathers the facts.

/** Android notification importance: 5 is the highest ("urgent", makes a sound and pops up). */
export const ANDROID_IMPORTANCE_MAX = 5;

export interface AlertFacts {
  /** False in a browser or Expo Go: push alerts need a real phone running a development or store build. */
  supported: boolean;
  permission: 'granted' | 'denied' | 'undetermined';
  /** The Android "booking_alerts" channel, or null where channels do not exist (iPhone). */
  channel: { importance: number; hasSound: boolean } | null;
  /** The push token (FCM) registered with the server for this phone, or null. */
  pushToken: string | null;
}

export type AlertItemId = 'permission' | 'channel' | 'token' | 'battery';
/** ok = done, action = the staff member must do something, unknown = cannot be checked from inside the app. */
export type AlertItemStatus = 'ok' | 'action' | 'unknown';
export interface AlertItem {
  id: AlertItemId;
  status: AlertItemStatus;
}

export function alertReadiness(f: AlertFacts): { ready: boolean; items: AlertItem[] } {
  if (!f.supported) {
    return {
      ready: false,
      items: [
        { id: 'permission', status: 'action' },
        { id: 'channel', status: 'action' },
        { id: 'token', status: 'action' },
        { id: 'battery', status: 'unknown' },
      ],
    };
  }
  const permission: AlertItemStatus = f.permission === 'granted' ? 'ok' : 'action';
  const channel: AlertItemStatus =
    f.channel === null ? 'ok' : f.channel.importance >= ANDROID_IMPORTANCE_MAX && f.channel.hasSound ? 'ok' : 'action';
  const token: AlertItemStatus = f.pushToken ? 'ok' : 'action';
  return {
    // Battery optimisation cannot be read by an app, so it never counts as "done"; the checklist keeps asking.
    ready: permission === 'ok' && channel === 'ok' && token === 'ok',
    items: [
      { id: 'permission', status: permission },
      { id: 'channel', status: channel },
      { id: 'token', status: token },
      { id: 'battery', status: 'unknown' },
    ],
  };
}

/** What the server pushes when a booking needs an answer. The app opens that booking when it is tapped. */
export interface BookingAlertData {
  type: 'new_booking' | 'booking_cancelled' | 'booking_dates_changed' | 'booking_dispute';
  booking_id: string;
}

/** A push the guest gets when the hotel answers (or does not). The server sends the booking and what happened to it. */
export interface BookingUpdateData {
  type: 'booking_update';
  booking_id: string;
  status: BookingUpdateStatus;
}

/** What the server says happened. Each opens the booking when the message is tapped (guestMessages in the server). */
const BOOKING_UPDATE_STATUSES = ['confirmed', 'declined', 'no_response', 'hotel_cancelled', 'needs_relocation', 'arrival_reminder', 'review_request'] as const;
export type BookingUpdateStatus = (typeof BOOKING_UPDATE_STATUSES)[number];

export function parseBookingUpdate(data: unknown): BookingUpdateData | null {
  const d = data as { type?: unknown; booking_id?: unknown; status?: unknown } | null;
  if (
    d && d.type === 'booking_update' && typeof d.booking_id === 'string' && d.booking_id.length > 0 &&
    BOOKING_UPDATE_STATUSES.includes(d.status as BookingUpdateStatus)
  ) {
    return { type: 'booking_update', booking_id: d.booking_id, status: d.status as BookingUpdateStatus };
  }
  return null;
}

/** A push saying support answered a request: open that conversation. */
export interface SupportAnswerData {
  type: 'support_answer';
  ticket_id: string;
}

export function parseSupportAnswer(data: unknown): SupportAnswerData | null {
  const d = data as { type?: unknown; ticket_id?: unknown } | null;
  if (d && d.type === 'support_answer' && typeof d.ticket_id === 'string' && d.ticket_id.length > 0) {
    return { type: 'support_answer', ticket_id: d.ticket_id };
  }
  return null;
}

export function parseBookingAlert(data: unknown): BookingAlertData | null {
  const d = data as { type?: unknown; booking_id?: unknown } | null;
  if (
    d && (d.type === 'new_booking' || d.type === 'booking_cancelled' || d.type === 'booking_dates_changed' || d.type === 'booking_dispute') &&
    typeof d.booking_id === 'string' && d.booking_id.length > 0
  ) {
    return { type: d.type, booking_id: d.booking_id };
  }
  return null;
}

/** A push saying the other side of a booking's chat wrote: open that chat. The words themselves are never in the push. */
export interface BookingMessageData {
  type: 'booking_message';
  booking_id: string;
}

export function parseBookingMessage(data: unknown): BookingMessageData | null {
  const d = data as { type?: unknown; booking_id?: unknown } | null;
  if (d && d.type === 'booking_message' && typeof d.booking_id === 'string' && d.booking_id.length > 0) {
    return { type: 'booking_message', booking_id: d.booking_id };
  }
  return null;
}

export interface PriceDropData {
  type: 'price_drop';
  property_id: string;
}

/** A push telling a guest that a hotel they saved got cheaper: tapping it opens the hotel. */
export function parsePriceDrop(data: unknown): PriceDropData | null {
  const d = data as { type?: unknown; property_id?: unknown } | null;
  if (d && d.type === 'price_drop' && typeof d.property_id === 'string' && d.property_id.length > 0) {
    return { type: 'price_drop', property_id: d.property_id };
  }
  return null;
}

/** A push telling an owner a guest reviewed the hotel: tapping it opens the reviews screen. */
export function isReviewAlert(data: unknown): boolean {
  return (data as { type?: unknown } | null)?.type === 'new_review';
}
