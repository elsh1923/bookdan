import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, View } from 'react-native';
import { ApiError } from '@bookdan/api-client';
import { statementFileName, statementMonths, todayAddis, type Statement } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { Button, Chip, EmptyState, T, colors, radius, spacing } from '@bookdan/ui';
import { api } from '../src/api';
import { HeaderBand } from '../src/HeaderBand';
import { exportCsv } from '../src/exportCsv';
import { monthLabel, price, shortDate } from '../src/format';

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: 3 }}>
      <T variant={strong ? 'h3' : 'small'} color={strong ? colors.ink : colors.inkSoft} style={{ flex: 1 }}>{label}</T>
      <T variant={strong ? 'h3' : 'small'}>{value}</T>
    </View>
  );
}

function summaryText(s: Statement, t: (k: string, o?: Record<string, unknown>) => string, mo: string[]): string {
  const lines = [
    `BOOKADDIS · ${s.hotel} · ${monthLabel(s.month, mo)}`,
    `${t('partner.st_opening')}: ${price(s.opening_santim)}`,
    `${t('partner.st_online_share')}: ${price(s.online_hotel_share_santim)}`,
    `${t('partner.st_online_commission')}: ${price(s.online_commission_santim)}`,
    `${t('partner.st_online_vat')}: ${price(s.online_vat_santim)}`,
    `${t('partner.st_pah_collected')}: ${price(s.pay_at_hotel_collected_santim)}`,
    `${t('partner.st_pah_commission')}: ${price(s.pay_at_hotel_commission_santim + s.pay_at_hotel_vat_santim)}`,
    `${t('partner.st_paid')}: ${price(s.paid_santim)}`,
    `${t('partner.st_received')}: ${price(s.received_santim)}`,
    `${t('partner.st_closing')}: ${price(Math.abs(s.closing_santim))} (${s.closing_santim >= 0 ? t('partner.st_owed_to_you') : t('partner.st_owed_to_bookdan')})`,
    '',
    ...s.lines.map((l) => `${shortDate(l.date, mo)} · ${l.reference} · ${l.guest_name} · ${price(l.net_santim)}`),
  ];
  return lines.join('\n');
}

/** A month's statement for the owner's hotel(s): the balance, the split of online bookings, pay-at-hotel commission, and every stay. */
export default function Statements() {
  const { t, i18n } = useTranslation();
  const mo = i18n.t('months.short', { returnObjects: true }) as unknown as string[];
  const router = useRouter();
  const { property } = useLocalSearchParams<{ property?: string }>();
  const months = statementMonths(todayAddis()); // two years back, for tax and accounting
  const [month, setMonth] = useState(months[0]);
  // Exporting a CSV: which hotel's file is being prepared, and how the last try ended.
  const [exporting, setExporting] = useState<string | null>(null);
  const [exportNote, setExportNote] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const q = useQuery({ queryKey: ['statements', month, property ?? ''], queryFn: () => api.getStatements(month, property || undefined), retry: false });
  const ownerOnly = q.error instanceof ApiError && q.error.code === 'FORBIDDEN';
  const offline = q.error instanceof ApiError && q.error.code === 'NETWORK';

  async function exportOne(s: Statement) {
    setExporting(s.property_id);
    setExportNote(null);
    try {
      const name = statementFileName(s.month, s.hotel);
      const result = await exportCsv(name, await api.getStatementCsv(s.month, s.property_id));
      if (result === 'saved') setExportNote({ tone: 'ok', text: t('partner.st_export_saved', { name }) });
    } catch (e) {
      setExportNote({ tone: 'error', text: t(e instanceof ApiError && e.code === 'NETWORK' ? 'partner.st_export_offline' : 'partner.st_export_failed') });
    } finally {
      setExporting(null);
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <HeaderBand compact title={t('partner.statements')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/earnings'))} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg }}>
        {/* 24 months in a row that scrolls, so the list does not push the statement off the screen. */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
          {months.map((m) => <Chip key={m} label={monthLabel(m, mo)} selected={month === m} onPress={() => { setMonth(m); setExportNote(null); }} />)}
        </ScrollView>
        {q.isPending ? (
          <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.primary} />
        ) : ownerOnly ? (
          <EmptyState icon="🔒" title={t('partner.statements')} body={t('partner.statements_owner_only')} />
        ) : q.isError ? (
          <EmptyState icon="⚠️" title={t(offline ? 'results.offline_title' : 'results.error_title')} body={t(offline ? 'results.offline_body' : 'results.error_body')} actionLabel={t('common.retry')} onAction={() => q.refetch()} />
        ) : (
          (q.data ?? []).map((s) => (
            <View key={s.property_id} style={{ marginTop: spacing.lg }}>
              <T variant="h2">{s.hotel}</T>
              <View style={{ marginTop: spacing.sm, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface }}>
                <Row label={t('partner.st_opening')} value={price(s.opening_santim)} />
                <Row label={t('partner.st_online_share')} value={price(s.online_hotel_share_santim)} />
                <Row label={t('partner.st_online_commission')} value={price(s.online_commission_santim)} />
                <Row label={t('partner.st_online_vat')} value={price(s.online_vat_santim)} />
                {s.pay_at_hotel_collected_santim > 0 ? <Row label={t('partner.st_pah_collected')} value={price(s.pay_at_hotel_collected_santim)} /> : null}
                {s.pay_at_hotel_commission_santim > 0 ? <Row label={t('partner.st_pah_commission')} value={price(s.pay_at_hotel_commission_santim + s.pay_at_hotel_vat_santim)} /> : null}
                <Row label={t('partner.st_paid')} value={price(s.paid_santim)} />
                {s.received_santim > 0 ? <Row label={t('partner.st_received')} value={price(s.received_santim)} /> : null}
                <View style={{ height: 1, backgroundColor: colors.line, marginVertical: spacing.xs }} />
                <Row strong label={t('partner.st_closing')} value={`${price(Math.abs(s.closing_santim))} · ${s.closing_santim >= 0 ? t('partner.st_owed_to_you') : t('partner.st_owed_to_bookdan')}`} />
              </View>
              <T variant="h3" style={{ marginTop: spacing.lg }}>{t('partner.st_stays')} ({s.lines.length})</T>
              {s.lines.length === 0 ? <T color={colors.muted} style={{ marginTop: spacing.xs }}>{t('partner.st_no_stays')}</T> : s.lines.map((l, i) => (
                <View key={i} style={{ marginTop: spacing.sm, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <T variant="h3" style={{ flex: 1 }} numberOfLines={1}>{l.guest_name}</T>
                    <T variant="h3">{price(l.net_santim)}</T>
                  </View>
                  <T variant="small" color={colors.muted}>{l.reference} · {shortDate(l.date, mo)} · {l.method === 'pay_at_hotel' ? t('partner.st_method_pah') : t('partner.st_method_online')}</T>
                </View>
              ))}
              <Button variant="secondary" icon="share-outline" title={t('partner.st_share')} onPress={() => Share.share({ message: summaryText(s, t as never, mo) })} style={{ marginTop: spacing.lg }} />
              <Button variant="secondary" icon="download-outline" title={t('partner.st_export')} onPress={() => exportOne(s)} loading={exporting === s.property_id} disabled={exporting !== null} style={{ marginTop: spacing.sm }} />
              {exportNote ? <T variant="small" accessibilityRole="alert" color={exportNote.tone === 'ok' ? colors.success : colors.danger} style={{ marginTop: spacing.xs }}>{exportNote.tone === 'ok' ? '✓' : '✕'} {exportNote.text}</T> : null}
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}
