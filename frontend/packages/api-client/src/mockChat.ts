// The demo's stand-in for the chat of a booking: kept in memory, open while the booking is confirmed or the stay is on or done.
import type { Chat, ChatMessage } from '@bookdan/domain';
import { ApiError } from './types';

const OPEN = ['CONFIRMED', 'CHECKED_IN', 'COMPLETED'];

export function createMockChats(fromHotel: boolean) {
  const all = new Map<string, ChatMessage[]>();
  return {
    read(bookingId: string, status: string): Chat {
      return { can_send: OPEN.includes(status), messages: [...(all.get(bookingId) ?? [])], server_time: new Date().toISOString() };
    },
    send(bookingId: string, status: string, body: string): void {
      if (!OPEN.includes(status)) throw new ApiError('CHAT_CLOSED', 'Messages cannot be sent for this booking');
      all.set(bookingId, [...(all.get(bookingId) ?? []), { from_hotel: fromHotel, body: body.trim(), created_at: new Date().toISOString() }]);
    },
  };
}
