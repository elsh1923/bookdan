import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';
import { ApiError } from '@bookdan/api-client';
import { useTranslation } from '@bookdan/i18n';
import { T, colors, radius, spacing } from '@bookdan/ui';

/**
 * Shown above bookings that are already on the phone when they could not be refreshed. The list stays: a short loss of signal must not hide a request
 * that has only minutes left.
 */
export function StaleNotice({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  const offline = error instanceof ApiError && error.code === 'NETWORK';
  return (
    <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.warningSoft }}>
      <Ionicons name="cloud-offline-outline" size={22} color={colors.warning} />
      <View style={{ flex: 1 }}>
        <T variant="h3">{t(offline ? 'results.offline_title' : 'results.error_title')}</T>
        <T variant="small" color={colors.inkSoft}>{t(offline ? 'partner.offline_answer' : 'results.error_body')}</T>
      </View>
      <Pressable accessibilityRole="button" onPress={onRetry} hitSlop={12}>
        <T variant="small" color={colors.primaryInk} style={{ fontWeight: '700' }}>{t('common.retry')}</T>
      </Pressable>
    </View>
  );
}
