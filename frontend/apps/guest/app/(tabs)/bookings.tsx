import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Booking } from '@bookdan/domain';
import { formatCountdown, heldTimeLeftMs, todayAddis } from '@bookdan/domain';
import { splitBookings } from '../../src/bookingHistory';
import { useTranslation } from '@bookdan/i18n';
import { Badge, Chip, EmptyState, PressableScale, Reveal, Skeleton, T, colors, radius, shadow, spacing } from '@bookdan/ui';
import { SectionTabs } from '../../src/SectionTabs';
import { useAuth } from '../../src/auth';
import { priceExact as price, shortDate } from '../../src/format';
import { useBookings } from '../../src/queries';
import { StatusBadge } from '../../src/StatusBadge';
import { pruneVouchers } from '../../src/voucherStore';
import { useDisplay } from '../../src/display';

type Tab = 'upcoming' | 'past' | 'cancelled' | 'failed';
const TAB_ICON: Record<Tab, keyof typeof Ionicons.glyphMap> = {
  upcoming: 'calendar-outline',
  past: 'checkmark-done-outline',
  cancelled: 'close-circle-outline',
  failed: 'alert-circle-outline',
};

// The guest's bookings in four tabs: upcoming, completed, cancelled and failed.
export default function Bookings() {
  useDisplay((st) => st.version); // redraw when the display currency changes
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const token = useAuth((s) => s.token);
  const query = useBookings(!!token);
  const months = i18n.t('months.short', { returnObjects: true }) as unknown as string[];
  // A booking waiting for payment shows its time left, counted from the server's clock; tick only while there is one.
  const anyHeld = (query.data ?? []).some((b) => b.status === 'HELD' && b.hold_expires_at);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!anyHeld) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [anyHeld]);
  const heldLeft = (b: Booking) => heldTimeLeftMs(b, now - query.dataUpdatedAt);
  // Vouchers are kept until the stay ends, then removed.
  useEffect(() => {
    if (query.data) pruneVouchers(query.data).catch(() => undefined);
  }, [query.data]);

  // One tab at a time: upcoming, completed, cancelled, failed.
  const [tab, setTab] = useState<Tab>('upcoming');
  const groups = useMemo(() => splitBookings(query.data ?? [], todayAddis()), [query.data]);
  const shown = groups[tab];
  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: 'upcoming', label: t('bookings.upcoming'), count: groups.upcoming.length },
    { key: 'past', label: t('bookings.completed'), count: groups.past.length },
    { key: 'cancelled', label: t('bookings.cancelled'), count: groups.cancelled.length },
    { key: 'failed', label: t('bookings.failed'), count: groups.failed.length },
  ];
  const emptyText: Record<Tab, { title: string; body: string }> = {
    upcoming: { title: t('bookings.empty_title'), body: t('bookings.empty_body') },
    past: { title: t('bookings.empty_completed'), body: t('bookings.empty_completed_body') },
    cancelled: { title: t('bookings.empty_cancelled'), body: t('bookings.empty_cancelled_body') },
    failed: { title: t('bookings.empty_failed'), body: t('bookings.empty_failed_body') },
  };

  const title = <T variant="h1" style={{ padding: spacing.lg }}>{t('bookings.title')}</T>;

  if (!token) {
    return (
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {title}
        <EmptyState
          icon="🎫"
          title={t('bookings.sign_in_title')}
          body={t('bookings.sign_in_body')}
          actionLabel={t('bookings.sign_in')}
          onAction={() => router.push('/signin')}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']}>
      {title}
      {query.isPending ? (
        <View style={{ padding: spacing.lg, paddingTop: 0, gap: spacing.md }}>
          {[0, 1, 2].map((i) => <Skeleton key={i} height={118} radius={radius.lg} />)}
        </View>
      ) : query.isError ? (
        <EmptyState icon="⚠️" title={t('bookings.error_title')} body={t('results.error_body')} actionLabel={t('common.retry')} onAction={() => query.refetch()} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(b) => b.id}
          contentContainerStyle={{ padding: spacing.lg, paddingTop: 0, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => query.refetch()} tintColor={colors.primary} />}
          ListHeaderComponent={
            <SectionTabs
              value={tab}
              onChange={setTab}
              tabs={tabs.map((x) => ({ key: x.key, label: `${x.label} ${x.count}`, icon: TAB_ICON[x.key] }))}
            />
          }
          ListEmptyComponent={
            <EmptyState icon="🎫" title={emptyText[tab].title} body={emptyText[tab].body} actionLabel={tab === 'upcoming' ? t('bookings.find') : undefined} onAction={tab === 'upcoming' ? () => router.navigate('/') : undefined} />
          }
          extraData={now}
          renderItem={({ item: b, index }) => {
            const left = heldLeft(b);
            const needsPayment = left !== null && left > 0; // still on hold: the guest has to finish paying
            return (
            <Reveal index={index}>
            <PressableScale
              accessibilityRole="button"
              accessibilityHint={needsPayment ? t('bookings.action_needed') : undefined}
              onPress={() => router.push({ pathname: '/booking/[id]', params: { id: b.id } })}
              scaleTo={0.98}
              style={[{ backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.md, borderWidth: needsPayment ? 1.5 : 1, borderColor: needsPayment ? colors.primary : colors.line }, shadow.card]}
            >
              {needsPayment ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md, paddingHorizontal: spacing.sm, paddingVertical: 6, borderRadius: radius.sm, backgroundColor: left < 120_000 ? colors.warningSoft : colors.primarySoft }}>
                  <Ionicons name="timer-outline" size={16} color={left < 120_000 ? colors.warning : colors.primaryInk} />
                  <T variant="small" color={left < 120_000 ? colors.warning : colors.primaryInk} style={{ flex: 1 }}>{t('bookings.action_needed')}</T>
                  <T variant="small" color={left < 120_000 ? colors.warning : colors.primaryInk} style={{ fontVariant: ['tabular-nums'] }}>{t('bookings.expires_in', { time: formatCountdown(left) })}</T>
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', gap: spacing.md }}>
                {/* The check-in date as a small tile: day on top, month under it. */}
                <View style={{ width: 62, borderRadius: radius.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.sm }}>
                  <T variant="h2" color={colors.primaryInk}>{b.check_in.split('-')[2]}</T>
                  <T variant="label" color={colors.primaryInk}>{(months[Number(b.check_in.split('-')[1]) - 1] ?? '').toUpperCase()}</T>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.sm }}>
                    <T variant="h3" style={{ flex: 1 }} numberOfLines={1}>{b.property_name}</T>
                    <StatusBadge status={b.status} nothingPaid={b.payment_method === 'pay_at_hotel'} released={b.released} />
                  </View>
                  <T variant="small" color={colors.inkSoft} numberOfLines={1}>{b.room_name}</T>
                  <T variant="small" color={colors.inkSoft} style={{ marginTop: spacing.xs }}>
                    {shortDate(b.check_in, months)} – {shortDate(b.check_out, months)} · {t('common.night', { count: b.nights })}
                  </T>
                </View>
              </View>
              <View style={{ height: 1, backgroundColor: colors.hairline, marginVertical: spacing.md }} />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <T variant="label" color={colors.muted}>{b.reference}</T>
                {b.unread_messages > 0 ? <Badge tone="warning" icon="💬" label={t('chat.new_count', { count: b.unread_messages })} /> : null}
                <T variant="h3" color={colors.primaryInk}>{price(b.total_santim, b.currency)}</T>
              </View>
            </PressableScale>
            </Reveal>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}
