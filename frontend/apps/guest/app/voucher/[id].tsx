import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { ApiError } from '@bookdan/api-client';
import { useTranslation } from '@bookdan/i18n';
import { Badge, EmptyState, Pop, ScreenHeader, T, colors, dark, radius, spacing } from '@bookdan/ui';
import { ActionTile } from '../../src/ActionTile';
import { Postmark, TicketBanner } from '../../src/PostcardArt';
import { api, isMockApi } from '../../src/api';
import { callPhone, openDirections } from '../../src/links';
import { priceExact as price, shortDate } from '../../src/format';
import { ensureVoucher, loadVoucher } from '../../src/voucherStore';
import { useDisplay } from '../../src/display';

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.sm, gap: spacing.md }}>
      <T color={colors.inkSoft}>{label}</T>
      <T style={{ flexShrink: 1, textAlign: 'right' }}>{value}</T>
    </View>
  );
}

export default function VoucherScreen() {
  useDisplay((st) => st.version); // redraw when the display currency changes
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [showPin, setShowPin] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  // Reads ONLY from this phone's secure storage, so it works in airplane mode.
  const voucher = useQuery({ queryKey: ['voucher', id], queryFn: () => loadVoucher(id), staleTime: Infinity, gcTime: Infinity });

  // If the phone cannot open the dialer or a map, show the number or address instead of doing nothing.
  async function attempt(opened: Promise<boolean>, fallback: string) {
    if (!(await opened)) Alert.alert(t('common.cannot_open_title'), t('common.cannot_open_body', { value: fallback }));
  }

  const back = () => (router.canGoBack() ? router.back() : router.replace('/bookings'));
  const header = <ScreenHeader compact title={t('voucher.title')} onBack={back} backLabel={t('common.back')} />;

  async function download() {
    setDownloading(true);
    setDownloadError(null);
    try {
      await ensureVoucher(id);
      await qc.invalidateQueries({ queryKey: ['voucher', id] });
    } catch (e) {
      setDownloadError(
        e instanceof ApiError && e.code === 'NETWORK' ? t('results.offline_body')
          : e instanceof ApiError && e.code === 'VOUCHER_NOT_READY' ? t('voucher.not_ready')
          : t('results.error_body'),
      );
    } finally {
      setDownloading(false);
    }
  }

  if (voucher.isPending) {
    return <View style={{ flex: 1, backgroundColor: colors.background }}>{header}<View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator size="large" color={colors.primary} /></View></View>;
  }

  const v = voucher.data;
  if (!v) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {header}
        <EmptyState
          icon="🎫"
          title={t('voucher.not_downloaded_title')}
          body={downloadError ?? t('voucher.not_downloaded_body')}
          actionLabel={downloading ? t('common.loading') : t('voucher.download')}
          onAction={download}
        />
      </View>
    );
  }

  const months = i18n.t('months.short', { returnObjects: true }) as unknown as string[];
  // The ticket is inset twice: the page's padding and its own.
  const qrSize = Math.min(Math.min(width, 640) - spacing.lg * 4 - 16, 232);
  const owed = v.balance_due_santim;

  return (
    <View style={{ flex: 1, backgroundColor: dark.bg }}>
      {header}
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xxl }}>
        <T color={dark.textSoft} style={{ textAlign: 'center' }}>{t('voucher.subtitle')}</T>

        {/* A tear-off ticket: the stay above the dashed line, the code to show at the desk below it. */}
        <Pop delay={120} style={{ marginTop: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, overflow: 'hidden' }}>
          <View style={{ height: 132, margin: spacing.md, borderRadius: radius.md, overflow: 'hidden' }}>
            <TicketBanner />
          </View>
          <View style={{ paddingHorizontal: spacing.lg }}>
            <T variant="displaySm">{v.property_name}</T>
            <T variant="small" color={colors.muted}>{v.address}</T>
            <View style={{ flexDirection: 'row', gap: spacing.md, marginTop: spacing.md }}>
              <View style={{ flex: 1 }}>
                <T variant="label" color={colors.muted}>{t('booking.check_in')}</T>
                <T variant="display" style={{ fontSize: 28, lineHeight: 36, fontVariant: ['lining-nums'] }}>{shortDate(v.check_in, months)}</T>
              </View>
              <View style={{ flex: 1 }}>
                <T variant="label" color={colors.muted}>{t('booking.check_out')}</T>
                <T variant="display" style={{ fontSize: 28, lineHeight: 36, fontVariant: ['lining-nums'] }}>{shortDate(v.check_out, months)}</T>
              </View>
            </View>
            {v.rooms > 1 ? <Line label={t('booking.room')} value={t('common.room', { count: v.rooms })} /> : null}
            <Line label={t('booking.guests')} value={`${v.guests} · ${v.guest_name}`} />
            {owed > 0 ? <Line label={t('voucher.balance_due')} value={price(owed, v.currency)} /> : <Line label={t('booking.paid_with')} value={t('voucher.paid_online')} />}
            <View style={{ alignItems: 'flex-end' }}>
              <Postmark label={t('status.CONFIRMED')} />
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm }}>
            <View style={{ width: 24, height: 24, borderRadius: 12, marginLeft: -12, backgroundColor: dark.bg }} />
            <View style={{ flex: 1, marginHorizontal: spacing.sm, borderTopWidth: 2, borderStyle: 'dashed', borderColor: colors.borderStrong }} />
            <View style={{ width: 24, height: 24, borderRadius: 12, marginRight: -12, backgroundColor: dark.bg }} />
          </View>

          <View style={{ alignItems: 'center', padding: spacing.lg }}>
            <QRCode value={v.token} size={qrSize} ecl="M" quietZone={8} />
            <T variant="h2" style={{ marginTop: spacing.md, letterSpacing: 2 }}>{v.reference}</T>
          </View>
        </Pop>

        <Pressable
          onPress={() => setShowPin((s) => !s)}
          accessibilityRole="button"
          accessibilityLabel={showPin ? t('voucher.hide_pin') : t('voucher.show_pin')}
          style={{ marginTop: spacing.md, minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, borderRadius: radius.md, backgroundColor: colors.primarySoft }}
        >
          <View>
            <T variant="label" color={colors.inkSoft}>{t('voucher.pin').toUpperCase()}</T>
            <T variant="displaySm" style={{ letterSpacing: 6 }}>{showPin ? v.pin : '••••'}</T>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <T variant="small" color={colors.primaryInk}>{showPin ? t('voucher.hide_pin') : t('voucher.show_pin')}</T>
            <Ionicons name={showPin ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.primaryInk} />
          </View>
        </Pressable>
        <T variant="small" color={dark.textSoft} style={{ marginTop: spacing.sm }}>{t('voucher.pin_note')}</T>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md }}>
          <Ionicons name="phone-portrait-outline" size={18} color={dark.accent} />
          <T variant="small" color={dark.text} style={{ flex: 1 }}>{t('voucher.offline_saved')}</T>
        </View>
        {isMockApi ? <View style={{ marginTop: spacing.sm }}><Badge tone="warning" icon="⚠" label="SIMULATED VOUCHER · not valid at a real hotel" /></View> : null}

        <View style={{ flexDirection: 'row', gap: spacing.md, marginTop: spacing.lg }}>
          {v.property_phone ? (
            <ActionTile icon="call-outline" label={t('booking.call_hotel')} onPress={() => { api.logHotelCall(id).catch(() => undefined); attempt(callPhone(v.property_phone), v.property_phone); }} />
          ) : null}
          <ActionTile
            icon="navigate-outline"
            label={t('voucher.directions')}
            onPress={() => attempt(openDirections({ lat: v.lat, lng: v.lng, label: v.property_name }), v.address)}
          />
        </View>
      </ScrollView>
    </View>
  );
}
