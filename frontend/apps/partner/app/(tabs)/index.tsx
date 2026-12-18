import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { ApiError } from '@bookdan/api-client';
import { INBOX_FILTERS, isAwaitingAnswer, matchesInboxFilter, matchesInboxSearch, sortInbox, todayAddis, type DeclineReason, type InboxFilter, type PartnerBooking } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { Button, Chip, EmptyState, MIN_TOUCH, Skeleton, T, colors, fonts, radius, spacing } from '@bookdan/ui';
import { api } from '../../src/api';
import { AwaitingCard, BookingRow } from '../../src/BookingCards';
import { DeclineSheet } from '../../src/DeclineSheet';
import { HeaderBand, StatTile } from '../../src/HeaderBand';
import { useInbox } from '../../src/queries';
import { StaleNotice } from '../../src/StaleNotice';
import { hotelHeading } from '../../src/hotelHeading';
import { useAnswers } from '../../src/useAnswers';

export default function Inbox() {
  const { t } = useTranslation();
  const router = useRouter();
  const inbox = useInbox();
  const { busyId, errors, answer, refresh } = useAnswers();
  const [declining, setDeclining] = useState<PartnerBooking | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<InboxFilter>('all');

  const items = useMemo(() => sortInbox(inbox.data?.items ?? []), [inbox.data]);
  // Bookings waiting for an answer are always shown, whatever is typed or picked below: a missed one is refunded after the deadline.
  const waiting = items.filter(isAwaitingAnswer);
  const answered = items.filter((b) => !isAwaitingAnswer(b));
  const today = todayAddis();
  const searched = answered.filter((b) => matchesInboxSearch(b, query));
  const others = searched.filter((b) => matchesInboxFilter(b, filter, today));
  const countFor = (f: InboxFilter) => searched.filter((b) => matchesInboxFilter(b, f, today)).length;
  const narrowed = query.trim() !== '' || filter !== 'all';
  const arriving = items.filter((b) => b.status === 'CONFIRMED' && b.check_in === today).length;
  const inHouse = items.filter((b) => b.status === 'CHECKED_IN').length;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: spacing.xxl }}
        refreshControl={<RefreshControl refreshing={inbox.isRefetching && !busyId} onRefresh={refresh} tintColor={colors.primary} />}
      >
        <HeaderBand eyebrow={hotelHeading(inbox.data, t)} title={t('partner.tab_bookings')}>
          {inbox.data ? (
            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
              <StatTile icon="timer-outline" value={waiting.length} label={t('partner.stat_waiting')} alert />
              <StatTile icon="log-in-outline" value={arriving} label={t('partner.stat_arriving')} />
              <StatTile icon="bed-outline" value={inHouse} label={t('partner.stat_inhouse')} />
            </View>
          ) : null}
        </HeaderBand>
        <View style={{ padding: spacing.lg }}>

        {inbox.isError && inbox.data ? <StaleNotice error={inbox.error} onRetry={() => inbox.refetch()} /> : null}
        {inbox.isPending ? (
          <View style={{ marginTop: spacing.lg, gap: spacing.md }}>
            <Skeleton height={176} radius={radius.lg} />
            <Skeleton height={96} radius={radius.md} />
            <Skeleton height={96} radius={radius.md} />
          </View>
        ) : inbox.isError && !inbox.data ? (
          <EmptyState
            icon="⚠️"
            title={t(inbox.error instanceof ApiError && inbox.error.code === 'NETWORK' ? 'results.offline_title' : 'results.error_title')}
            body={t(inbox.error instanceof ApiError && inbox.error.code === 'NETWORK' ? 'results.offline_body' : 'results.error_body')}
            actionLabel={t('common.retry')}
            onAction={() => inbox.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyState icon="📭" title={t('partner.empty_title')} body={t('partner.empty_body')} />
        ) : (
          <>
            {waiting.length > 0 ? (
              <View style={{ marginTop: spacing.lg }}>
                <T variant="h3" style={{ marginBottom: spacing.sm }}>{t('partner.waiting_title')} ({waiting.length})</T>
                {waiting.map((b, i) => (
                  <Animated.View key={b.id} layout={LinearTransition.duration(260)} entering={FadeInDown.delay(Math.min(i, 6) * 70).duration(380)} exiting={FadeOut.duration(180)}>
                  <AwaitingCard
                    b={b}
                    receivedAt={inbox.dataUpdatedAt}
                    busy={busyId === b.id}
                    error={errors[b.id] || null}
                    onAccept={() => answer(b, () => api.acceptBooking(b.id))}
                    onDecline={() => setDeclining(b)}
                    onTimeUp={refresh}
                    onOpen={() => router.push({ pathname: '/booking/[id]', params: { id: b.id } })}
                  />
                  </Animated.View>
                ))}
              </View>
            ) : null}

            {answered.length > 0 ? (
              <View style={{ marginTop: spacing.lg }}>
                <T variant="h3" style={{ marginBottom: spacing.sm }}>{t('partner.upcoming_title')}</T>
                <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: MIN_TOUCH, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface }}>
                  <Ionicons name="search" size={18} color={colors.muted} />
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    accessibilityLabel={t('partner.search_label')}
                    placeholder={t('partner.search_placeholder')}
                    placeholderTextColor={colors.muted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="search"
                    style={{ flex: 1, minHeight: MIN_TOUCH, paddingHorizontal: spacing.sm, fontFamily: fonts.regular, fontSize: 16, color: colors.ink }}
                  />
                  {query ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={t('partner.search_clear')} onPress={() => setQuery('')} hitSlop={12}>
                      <Ionicons name="close-circle" size={20} color={colors.muted} />
                    </Pressable>
                  ) : null}
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.sm, paddingVertical: spacing.md }}>
                  {INBOX_FILTERS.map((f) => (
                    <Chip key={f} label={f === 'all' ? t('partner.filter_all') : `${t(`partner.filter_${f}`)} (${countFor(f)})`} selected={filter === f} onPress={() => setFilter(f)} />
                  ))}
                </ScrollView>
                {others.length === 0 ? (
                  <View style={{ alignItems: 'center', padding: spacing.lg, gap: spacing.sm }}>
                    <T variant="h3">{t('partner.filter_empty_title')}</T>
                    <T color={colors.inkSoft} style={{ textAlign: 'center' }}>{t('partner.filter_empty_body')}</T>
                    {narrowed ? <Button variant="secondary" title={t('partner.filter_reset')} onPress={() => { setQuery(''); setFilter('all'); }} /> : null}
                  </View>
                ) : null}
                {others.map((b, i) => (
                  <Animated.View key={b.id} layout={LinearTransition.duration(260)} entering={FadeInDown.delay(Math.min(i, 6) * 70).duration(380)}>
                    <BookingRow b={b} note={errors[b.id] || null} onOpen={() => router.push({ pathname: '/booking/[id]', params: { id: b.id } })} />
                  </Animated.View>
                ))}
              </View>
            ) : null}
          </>
        )}
        </View>
      </ScrollView>

      <DeclineSheet
        unpaid={!!declining && declining.balance_due_santim > 0}
        visible={!!declining}
        busy={!!declining && busyId === declining.id}
        onClose={() => setDeclining(null)}
        onConfirm={async (reason: DeclineReason) => {
          if (!declining) return;
          const outcome = await answer(declining, () => api.declineBooking(declining.id, reason));
          if (outcome !== 'offline') setDeclining(null); // offline: keep the sheet open so the hotel can try again
        }}
      />
    </View>
  );
}
