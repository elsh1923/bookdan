import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import { ApiError } from '@bookdan/api-client';
import { earningsHasMore, type EarningLine, type HotelEarnings } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { Badge, Button, EmptyState, Reveal, Skeleton, T, colors, radius, spacing } from '@bookdan/ui';
import { HeaderBand } from '../../src/HeaderBand';
import { price, shortDate } from '../../src/format';
import { useEarnings } from '../../src/queries';

function Tile({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flex: 1, padding: spacing.md, borderRadius: radius.md, backgroundColor: strong ? colors.primarySoft : colors.surface, borderWidth: strong ? 0 : 1, borderColor: colors.line }}>
      <T variant="label" color={colors.muted}>{label.toUpperCase()}</T>
      <T variant="h3" color={strong ? colors.primaryInk : colors.ink} style={{ marginTop: 2 }}>{value}</T>
    </View>
  );
}

function Split({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
      <T variant="small" color={colors.inkSoft}>{label}</T>
      <T variant="small">{value}</T>
    </View>
  );
}

function Line({ l, months }: { l: EarningLine; months: string[] }) {
  const { t } = useTranslation();
  const atHotel = l.method === 'pay_at_hotel';
  const state = l.held
    ? { tone: 'warning' as const, icon: '!', label: t(l.status === 'DISPUTED' ? 'partner.earnings_state_held_dispute' : 'partner.earnings_state_held_relocation') }
    : l.ready
      ? { tone: 'success' as const, icon: '✓', label: t(atHotel ? 'partner.earnings_state_counted' : 'partner.earnings_state_ready') }
      : { tone: 'neutral' as const, icon: '…', label: t('partner.earnings_state_upcoming') };
  return (
    <View style={{ padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, marginBottom: spacing.sm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
        <T variant="h3" style={{ flex: 1 }} numberOfLines={1}>{l.guest_name}</T>
        <Badge tone={state.tone} icon={state.icon} label={state.label} />
      </View>
      <T variant="small" color={colors.muted}>{l.reference} · {shortDate(l.check_in, months)} – {shortDate(l.check_out, months)} · {t(atHotel ? 'partner.earnings_paid_at_hotel' : 'partner.earnings_paid_online')}</T>
      <View style={{ marginTop: spacing.sm, gap: 2 }}>
        {atHotel ? <Split label={t('partner.earnings_collected')} value={price(l.collected_santim)} /> : <Split label={t('partner.earnings_gross')} value={price(l.gross_santim)} />}
        {l.discount_santim > 0 ? <Split label={t('partner.earnings_coupon')} value={price(l.discount_santim)} /> : null}
        <Split label={t('partner.earnings_commission')} value={`− ${price(l.commission_santim)}`} />
        <Split label={t('partner.earnings_vat')} value={`− ${price(l.vat_santim)}`} />
        <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 4 }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
          <T style={{ flex: 1 }}>{t(atHotel ? 'partner.earnings_you_owe' : 'partner.earnings_net')}</T>
          <T variant="h3">{price(atHotel ? -l.net_santim : l.net_santim)}</T>
        </View>
        {atHotel ? <T variant="small" color={colors.muted}>{t('partner.earnings_owe_note')}</T> : null}
      </View>
    </View>
  );
}

/** Shown under a list that stops short: where the older ones are. */
function MoreInStatements({ text, onPress }: { text: string; onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={{ marginTop: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.primarySoft }}>
      <T variant="small" color={colors.inkSoft}>{text}</T>
      <Button variant="secondary" icon="document-text-outline" title={t('partner.statements')} onPress={onPress} style={{ marginTop: spacing.sm }} />
    </View>
  );
}

function Hotel({ h, showName, months }: { h: HotelEarnings; showName: boolean; months: string[] }) {
  const { t } = useTranslation();
  const router = useRouter();
  const more = earningsHasMore(h);
  const toStatements = () => router.push({ pathname: '/statements', params: { property: h.id } });
  return (
    <View style={{ marginTop: spacing.lg }}>
      {showName ? <T variant="h2" style={{ marginBottom: spacing.sm }}>{h.name}</T> : null}
      <Tile strong label={t('partner.earnings_to_pay')} value={price(h.to_pay_santim)} />
      {h.owes_santim > 0 ? (
        <View style={{ marginTop: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.warningSoft }}>
          <T variant="label" color={colors.warning}>{t('partner.owes_bookdan').toUpperCase()}</T>
          <T variant="h3" style={{ marginTop: 2 }}>{price(h.owes_santim)}</T>
          <T variant="small" color={colors.inkSoft} style={{ marginTop: spacing.xs }}>{t('partner.owes_note')}</T>
        </View>
      ) : null}
      <Button variant="secondary" icon="document-text-outline" title={t('partner.statements')} onPress={toStatements} style={{ marginTop: spacing.sm }} />
      <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
        <Tile label={t('partner.earnings_upcoming')} value={price(h.upcoming_santim)} />
        <Tile label={t('partner.earnings_paid')} value={price(h.paid_santim)} />
      </View>
      {h.received_santim > 0 ? (
        <View style={{ marginTop: spacing.sm }}>
          <Tile label={t('partner.earnings_received')} value={price(h.received_santim)} />
          <T variant="small" color={colors.muted} style={{ marginTop: spacing.xs }}>{t('partner.earnings_received_note')}</T>
        </View>
      ) : null}
      {h.held_santim !== 0 ? (
        <View style={{ marginTop: spacing.sm }}>
          <Tile label={t('partner.earnings_held')} value={price(h.held_santim)} />
          <T variant="small" color={colors.muted} style={{ marginTop: spacing.xs }}>{t('partner.earnings_held_note')}</T>
        </View>
      ) : null}
      <T variant="small" color={colors.muted} style={{ marginTop: spacing.sm }}>{t('partner.earnings_note')}</T>

      <T variant="h3" style={{ marginTop: spacing.xl, marginBottom: spacing.sm }}>{t('partner.earnings_payouts')}</T>
      {h.payouts.length === 0 ? (
        <T color={colors.inkSoft}>{t('partner.earnings_no_payouts')}</T>
      ) : (
        h.payouts.map((p) => (
          <View key={p.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.line }}>
            <View style={{ flex: 1 }}>
              <T>{price(p.amount_santim)}</T>
              <T variant="small" color={colors.muted}>{p.reference}</T>
            </View>
            <T variant="small" color={colors.inkSoft}>{shortDate(p.paid_at.slice(0, 10), months)}</T>
          </View>
        ))
      )}
      {more.payouts && h.payouts.length > 0 ? <MoreInStatements text={t('partner.earnings_more_payouts', { count: h.payouts.length })} onPress={toStatements} /> : null}

      <T variant="h3" style={{ marginTop: spacing.xl, marginBottom: spacing.sm }}>{t('partner.earnings_bookings')}</T>
      {h.items.length === 0 ? <T color={colors.inkSoft}>{t('partner.earnings_none')}</T> : h.items.map((l) => <Line key={l.booking_id} l={l} months={months} />)}
      {more.items && h.items.length > 0 ? <MoreInStatements text={t('partner.earnings_more_items', { count: h.items.length })} onPress={toStatements} /> : null}
    </View>
  );
}

/** What the owner has earned, what is waiting to be paid to them, and what was already paid. Owners only. */
export default function Earnings() {
  const { t, i18n } = useTranslation();
  const earnings = useEarnings();
  const months = i18n.t('months.short', { returnObjects: true }) as unknown as string[];
  const hotels = earnings.data?.hotels ?? [];

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: spacing.xxl }}
        refreshControl={<RefreshControl refreshing={earnings.isRefetching} onRefresh={() => earnings.refetch()} tintColor={colors.primary} />}
      >
        <HeaderBand eyebrow={t('partner.tab_earnings')} title={t('partner.earnings_title')} />
        <View style={{ padding: spacing.lg }}>
        {earnings.isPending ? (
          <View style={{ marginTop: spacing.lg, gap: spacing.md }}>
            <Skeleton height={80} radius={radius.md} />
            <Skeleton height={140} radius={radius.md} />
          </View>
        ) : earnings.isError ? (
          <EmptyState
            icon={earnings.error instanceof ApiError && earnings.error.code === 'FORBIDDEN' ? '🔒' : '⚠️'}
            title={t(earnings.error instanceof ApiError && earnings.error.code === 'FORBIDDEN' ? 'partner.earnings_owner_only' : earnings.error instanceof ApiError && earnings.error.code === 'NETWORK' ? 'results.offline_title' : 'results.error_title')}
            body={t(earnings.error instanceof ApiError && earnings.error.code === 'FORBIDDEN' ? 'partner.earnings_owner_only_body' : earnings.error instanceof ApiError && earnings.error.code === 'NETWORK' ? 'results.offline_body' : 'results.error_body')}
            actionLabel={t('common.retry')}
            onAction={() => earnings.refetch()}
          />
        ) : (
          <Reveal>
            {hotels.map((h) => <Hotel key={h.id} h={h} showName={hotels.length > 1} months={months} />)}
            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xl }}>
              <Ionicons name="information-circle-outline" size={18} color={colors.muted} />
              <T variant="small" color={colors.muted} style={{ flex: 1 }}>{t('partner.earnings_pay_at_hotel')}</T>
            </View>
          </Reveal>
        )}
        </View>
      </ScrollView>
    </View>
  );
}
