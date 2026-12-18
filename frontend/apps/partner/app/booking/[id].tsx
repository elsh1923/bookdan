import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { ApiError } from '@bookdan/api-client';
import { canMarkNoShow, isAwaitingAnswer, noShowFromLabel, todayAddis, type DeclineReason, type HotelProblemReason } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { Button, EmptyState, Reveal, Skeleton, T, colors, radius, spacing } from '@bookdan/ui';
import { HeaderBand } from '../../src/HeaderBand';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../src/api';
import { checkinErrorKey } from '../../src/checkin';
import { confirmAction } from '../../src/confirm';
import { AwaitingCard, BookingRow } from '../../src/BookingCards';
import { DeclineSheet } from '../../src/DeclineSheet';
import { DisputePanel } from '../../src/DisputePanel';
import { HotelProblemSheet } from '../../src/HotelProblemSheet';
import { GuestProfileCard } from '../../src/GuestProfileCard';
import { usePartnerBooking } from '../../src/queries';
import { StaleNotice } from '../../src/StaleNotice';
import { usePrefs } from '../../src/store';
import { useAnswers } from '../../src/useAnswers';

/** One booking, full screen. A tapped new-booking alert opens this, so the hotel can answer straight away. */
export default function BookingScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { query: detail, receivedAt } = usePartnerBooking(id);
  const { busyId, errors, answer, refresh } = useAnswers();
  const [declining, setDeclining] = useState(false);
  const qc = useQueryClient();
  // Only owners may cancel. Until the app knows the role (null), the button shows and the server decides.
  const notOwner = usePrefs((s) => s.owner) === false;
  const [checkingIn, setCheckingIn] = useState(false);
  const [markingNoShow, setMarkingNoShow] = useState(false);
  const [checkinError, setCheckinError] = useState<string | null>(null);
  // Cancelling a confirmed booking, or reporting that the hotel cannot host the guest.
  const [problem, setProblem] = useState<'cancel' | 'host' | null>(null);
  const [problemBusy, setProblemBusy] = useState(false);
  const [problemError, setProblemError] = useState<string | null>(null);
  async function reportProblem(bookingId: string, reason: HotelProblemReason, note: string) {
    setProblemBusy(true);
    setProblemError(null);
    try {
      const extra = note || undefined;
      if (problem === 'cancel') await api.cancelBooking(bookingId, reason, extra);
      else await api.relocateBooking(bookingId, reason, extra);
      await qc.invalidateQueries({ queryKey: ['inbox'] });
      qc.invalidateQueries({ queryKey: ['rooms-chart'] });
      setProblem(null);
    } catch (e) {
      setProblemError(
        e instanceof ApiError && e.code === 'FORBIDDEN' ? t('partner.owner_only')
          : e instanceof ApiError && e.code === 'NETWORK' ? t('results.offline_body')
          : t('results.error_body'),
      );
    } finally {
      setProblemBusy(false);
    }
  }

  // The guest never came: the hotel keeps its share and the nights still to come go back on sale. It asks first, because the app cannot undo it.
  // confirmAction, not Alert.alert: on the web Alert shows nothing, so the tap would do nothing there.
  async function markNoShow(bookingId: string) {
    setMarkingNoShow(true);
    setCheckinError(null);
    try {
      await api.markNoShow(bookingId);
      await qc.invalidateQueries({ queryKey: ['inbox'] });
      qc.invalidateQueries({ queryKey: ['rooms-chart'] });
    } catch (e) {
      setCheckinError(t(checkinErrorKey(e)));
    } finally {
      setMarkingNoShow(false);
    }
  }
  function noShow(bookingId: string) {
    confirmAction({
      title: t('partner.no_show_title'),
      body: t('partner.no_show_body'),
      confirm: t('partner.no_show_button'),
      cancel: t('common.cancel'),
      destructive: true,
      onConfirm: () => void markNoShow(bookingId),
    });
  }

  // For a guest who arrives without the voucher: the receptionist checks them in from the booking. The server decides if it is allowed.
  async function checkIn(bookingId: string) {
    setCheckingIn(true);
    setCheckinError(null);
    try {
      await api.checkInGuest(bookingId);
      await qc.invalidateQueries({ queryKey: ['inbox'] });
    } catch (e) {
      setCheckinError(t(checkinErrorKey(e)));
    } finally {
      setCheckingIn(false);
    }
  }

  const booking = detail.data;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const cancelControl = notOwner ? (
    <T variant="small" color={colors.muted} style={{ marginTop: spacing.sm, textAlign: 'center' }}>{t('partner.owner_only')}</T>
  ) : (
    <Button variant="ghost" icon="close-circle-outline" title={t('partner.cancel_booking_short')} onPress={() => { setProblemError(null); setProblem('cancel'); }} style={{ marginTop: spacing.xs }} />
  );

  const header = <HeaderBand compact title={t('partner.booking_title')} eyebrow={booking?.reference} onBack={back} />;

  let body;
  if (detail.isPending) {
    body = <View style={{ gap: spacing.md }}><Skeleton height={176} radius={radius.lg} /><Skeleton height={220} radius={radius.lg} /></View>;
  } else if (detail.isError && !detail.data && !(detail.error instanceof ApiError && detail.error.code === 'NOT_FOUND')) {
    body = (
      <EmptyState
        icon="⚠️"
        title={t(detail.error instanceof ApiError && detail.error.code === 'NETWORK' ? 'results.offline_title' : 'results.error_title')}
        body={t(detail.error instanceof ApiError && detail.error.code === 'NETWORK' ? 'results.offline_body' : 'results.error_body')}
        actionLabel={t('common.retry')}
        onAction={() => detail.refetch()}
      />
    );
  } else if (!booking) {
    // Not found: it does not exist, is not this hotel's, or was never paid for. The server answers all three alike.
    body = <EmptyState icon="🔎" title={t('results.error_title')} body={t('partner.already_answered')} actionLabel={t('common.back')} onAction={back} />;
  } else if (isAwaitingAnswer(booking)) {
    body = (
      <AwaitingCard
        b={booking}
        receivedAt={receivedAt}
        busy={busyId === booking.id}
        error={errors[booking.id] || null}
        onAccept={() => answer(booking, () => api.acceptBooking(booking.id))}
        onDecline={() => setDeclining(true)}
        onTimeUp={refresh}
      />
    );
  } else {
    body = (
      <View>
        <BookingRow b={booking} note={errors[booking.id] || null} />
        {booking.status === 'CONFIRMED' && booking.check_in <= todayAddis() ? <Button title={t('partner.checkin_confirm')} icon="log-in-outline" onPress={() => checkIn(booking.id)} loading={checkingIn} /> : null}
        {canMarkNoShow(booking) ? <Button variant="ghost" title={t('partner.no_show_button')} onPress={() => noShow(booking.id)} loading={markingNoShow} style={{ marginTop: spacing.sm }} /> : null}
        {booking.status === 'CONFIRMED' && booking.check_in === todayAddis() && !canMarkNoShow(booking) ? <T variant="small" color={colors.muted} style={{ marginTop: spacing.sm, textAlign: 'center' }}>{t('partner.no_show_later', { time: noShowFromLabel(booking) })}</T> : null}
        {booking.checked_in_at ? <T variant="small" color={colors.success}>{t('partner.checkin_done')}</T> : null}
        {booking.status === 'CONFIRMED' ? (
          <View style={{ marginTop: spacing.md }}>
            <Button variant="secondary" icon="swap-horizontal-outline" title={t('partner.cannot_host')} onPress={() => { setProblemError(null); setProblem('host'); }} />
            {cancelControl}
          </View>
        ) : null}
        {booking.status === 'NEEDS_RELOCATION' ? (
          <View style={{ marginTop: spacing.md }}>
            <T variant="small" color={colors.inkSoft}>{t('partner.relocation_waiting')}</T>
            {cancelControl}
          </View>
        ) : null}
        {booking.status === 'DISPUTED' ? <DisputePanel bookingId={booking.id} /> : null}
        <Button variant="ghost" icon="chatbubbles-outline" title={t('support.get_help')} onPress={() => router.push({ pathname: '/support/new', params: { booking: booking.id, ref: booking.reference } })} style={{ marginTop: spacing.sm }} />
        {checkinError ? <T variant="small" color={colors.danger} style={{ marginTop: spacing.sm }}>{checkinError}</T> : null}
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {header}
      <ScrollView contentContainerStyle={{ padding: spacing.lg }}>
        {detail.isError && detail.data ? <StaleNotice error={detail.error} onRetry={() => detail.refetch()} /> : null}
        <Reveal>{body}</Reveal>
        {booking ? <Reveal index={2} style={{ marginTop: spacing.lg }}><GuestProfileCard booking={booking} /></Reveal> : null}
      </ScrollView>
      <HotelProblemSheet
        visible={problem !== null && !!booking}
        busy={problemBusy}
        error={problemError}
        title={problem === 'cancel' ? t('partner.cancel_title') : t('partner.cannot_host_title')}
        note={problem === 'cancel' ? t('partner.cancel_note') : t('partner.cannot_host_note')}
        confirmLabel={problem === 'cancel' ? t('partner.cancel_confirm') : t('partner.cannot_host_confirm')}
        onClose={() => setProblem(null)}
        onConfirm={(reason, note) => booking && reportProblem(booking.id, reason, note)}
      />
      <DeclineSheet
        unpaid={!!booking && booking.balance_due_santim > 0}
        visible={declining && !!booking}
        busy={!!booking && busyId === booking.id}
        onClose={() => setDeclining(false)}
        onConfirm={async (reason: DeclineReason) => {
          if (!booking) return;
          const outcome = await answer(booking, () => api.declineBooking(booking.id, reason));
          if (outcome !== 'offline') setDeclining(false);
        }}
      />
    </View>
  );
}
