import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';
import { ApiError } from '@bookdan/api-client';
import { useTranslation } from '@bookdan/i18n';
import { T, colors, radius, spacing } from '@bookdan/ui';

/**
 * Shown above what is already on the phone (bookings, the rooms chart) when it could not be refreshed. It stays: a short loss of signal must not hide a request
 * that has only minutes left.
 */
export function StaleNotice({ error, onRetry, offlineBody }: { error: unknown; onRetry: () => void; offlineBody?: string }) {
  const { t } = useTranslation();
  const offline = error instanceof ApiError && error.code === 'NETWORK';
  return (
    <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.warningSoft }}>
      <Ionicons name="cloud-offline-outline" size={22} color={colors.warning} />
      <View style={{ flex: 1 }}>
        <T variant="h3">{t(offline ? 'results.offline_title' : 'results.error_title')}</T>
        <T variant="small" color={colors.inkSoft}>{offline ? offlineBody ?? t('partner.offline_answer') : t('results.error_body')}</T>
      </View>
      <Pressable accessibilityRole="button" onPress={onRetry} hitSlop={12}>
        <T variant="small" color={colors.primaryInk} style={{ fontWeight: '700' }}>{t('common.retry')}</T>
      </Pressable>
    </View>
  );
}
