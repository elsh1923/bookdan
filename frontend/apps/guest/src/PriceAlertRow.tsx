import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Switch, View } from 'react-native';
import { useTranslation } from '@bookdan/i18n';
import { T, colors, spacing } from '@bookdan/ui';
import { api } from './api';
import { enableBookingUpdates, readNotifyStatus } from './notifications';

const KEY = ['price-alerts'];

/** The switch for "a hotel you saved got cheaper" notifications, on the account screen. */
export function PriceAlertRow() {
  const { t } = useTranslation();
  const cache = useQueryClient();
  const setting = useQuery({ queryKey: KEY, queryFn: () => api.getPriceAlerts() });
  const phone = useQuery({ queryKey: ['notify-status'], queryFn: readNotifyStatus });
  const save = useMutation({
    mutationFn: (enabled: boolean) => api.setPriceAlerts(enabled),
    onMutate: (enabled) => cache.setQueryData(KEY, enabled),
    onError: (_e, enabled) => cache.setQueryData(KEY, !enabled),
  });
  const enabled = setting.data ?? false;

  const change = async (on: boolean) => {
    save.mutate(on);
    // Switching on is the moment to ask for the permission the notices need.
    if (on) {
      await enableBookingUpdates();
      phone.refetch();
    }
  };

  // On, but this phone has not allowed notifications: show it off and say why, or the guest waits for messages that cannot come.
  // Switching it on is then how the permission gets asked.
  const silent = enabled && (phone.data === 'denied' || phone.data === 'off');
  const sub = save.isError ? t('account.price_alerts_failed') : silent ? t('account.price_alerts_phone') : t('account.price_alerts_sub');

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.hairline }}>
      <Ionicons name="pricetag-outline" size={22} color={colors.ink} />
      <View style={{ flex: 1 }}>
        <T variant="h3" color={colors.ink}>{t('account.price_alerts')}</T>
        <T variant="small" color={save.isError ? colors.danger : colors.inkSoft}>{sub}</T>
      </View>
      <Switch
        accessibilityLabel={t('account.price_alerts')}
        value={enabled && !silent}
        disabled={setting.data === undefined || save.isPending}
        onValueChange={change}
        trackColor={{ true: colors.primary, false: colors.muted }}
        thumbColor={colors.surface}
      />
    </View>
  );
}
