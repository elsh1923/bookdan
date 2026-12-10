import { Ionicons } from '@expo/vector-icons';
import type { ErrorBoundaryProps } from 'expo-router';
import { getLocales } from 'expo-localization';
import { useEffect } from 'react';
import { View } from 'react-native';
import { i18next, initI18n, pickLanguage, useTranslation } from '@bookdan/i18n';
import { Button, T, colors, radius, spacing } from '@bookdan/ui';
import { reportRenderError } from './crashReporting';

/**
 * Shown in place of the app when a screen throws while drawing. The error is reported (scrubbed) and the person can try again.
 * It relies on nothing the failed screen may have set up: it starts translations itself if they are not running yet.
 */
export function CrashScreen({ error, retry }: ErrorBoundaryProps) {
  if (!i18next.isInitialized) initI18n(pickLanguage(getLocales()[0]?.languageTag));
  const { t } = useTranslation();
  useEffect(() => {
    reportRenderError(error);
  }, [error]);
  return (
    <View
      accessibilityRole="alert"
      style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', padding: spacing.xl }}
    >
      <View style={{ width: 84, height: 84, borderRadius: radius.lg, backgroundColor: colors.warningSoft, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.lg }}>
        <Ionicons name="alert-circle-outline" size={40} color={colors.warning} />
      </View>
      <T variant="h1" style={{ textAlign: 'center' }}>{t('crash.title')}</T>
      <T color={colors.muted} style={{ textAlign: 'center', marginTop: spacing.sm, marginBottom: spacing.xl, maxWidth: 320 }}>{t('crash.body')}</T>
      <Button title={t('crash.retry')} icon="refresh" onPress={() => void retry()} />
    </View>
  );
}
