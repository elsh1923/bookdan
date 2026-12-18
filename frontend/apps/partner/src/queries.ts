import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@bookdan/api-client';
import type { PartnerBookingList } from '@bookdan/domain';
import { api } from './api';

/**
 * The hotel's bookings. Polled every 15 seconds while the app is open; the real backend also sends a push
 * alert for each new booking, because a phone in a pocket does not poll.
 */
export function useInbox() {
  return useQuery({ queryKey: ['inbox'], queryFn: () => api.listBookings(), refetchInterval: 15_000 });
}

/**
 * One booking, fetched by its id, so an older one (a dispute after the inbox's two-week window, a tapped alert) opens too. While it loads
 * the inbox's copy is shown if there is one. Its key starts with 'inbox', so everything that refreshes the inbox refreshes this too.
 * receivedAt is when the shown copy came from the server, which the answer countdown needs.
 */
export function usePartnerBooking(id: string | undefined) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['inbox', 'booking', id],
    queryFn: () => api.getBooking(id as string),
    enabled: !!id,
    refetchInterval: 15_000,
    retry: (count, e) => !(e instanceof ApiError && e.code === 'NOT_FOUND') && count < 1, // not found is an answer, not a hiccup
    placeholderData: () => qc.getQueryData<PartnerBookingList>(['inbox'])?.items.find((b) => b.id === id),
  });
  const receivedAt = query.isPlaceholderData ? qc.getQueryState(['inbox'])?.dataUpdatedAt ?? 0 : query.dataUpdatedAt;
  return { query, receivedAt };
}

/** What the owner's hotels earned. A receptionist gets FORBIDDEN, which hides the tab; it is not retried. */
export function useEarnings() {
  return useQuery({
    queryKey: ['earnings'],
    queryFn: () => api.getEarnings(),
    retry: (count, e) => !(e instanceof ApiError && e.code === 'FORBIDDEN') && count < 1,
    refetchInterval: 60_000,
  });
}

/** The signed-in person's optional alert choices, per hotel. */
export function useAlertPrefs() {
  return useQuery({ queryKey: ['alert-prefs'], queryFn: () => api.getAlertPreferences(), staleTime: 60_000 });
}

/** Translation key for why an answer (accept or decline) failed. */
export function answerErrorKey(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'NETWORK') return 'partner.offline_answer'; // an answer cannot be queued: the deadline is short
    if (e.code === 'DEADLINE_PASSED') return 'partner.deadline_passed';
    if (e.code === 'INVALID_STATE') return 'partner.already_answered';
  }
  return 'partner.answer_failed';
}
