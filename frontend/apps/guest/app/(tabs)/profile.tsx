import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LANGUAGE_NAMES, SUPPORTED_LANGUAGES, useTranslation } from '@bookdan/i18n';
import { currencyInfo, currencyName } from '@bookdan/domain';
import { Badge, Button, Chip, PressableScale, Reveal, T, colors, radius, spacing } from '@bookdan/ui';
import { api, isMockApi, publicSiteUrl } from '../../src/api';
import { useAuth } from '../../src/auth';
import { AccountHeader } from '../../src/AccountHeader';
import { LoyaltyCard } from '../../src/LoyaltyCard';
import { useDisplay } from '../../src/display';
import { usePrefs } from '../../src/store';

export default function Profile() {
  const { t, i18n } = useTranslation();
  const { setLanguage, setCurrency } = usePrefs();
  // Only currencies with a fresh server rate can be chosen; `shown` is what the app is actually showing.
  const shown = useDisplay((s) => s.currency);
  const available = useDisplay((s) => s.available);
  const router = useRouter();
  const identity = useAuth((s) => s.identity);
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xxl }}>
      <Reveal><T variant="h1">{t('profile.title')}</T></Reveal>

      {/* Signed in: who it is, and the way to My account (edit profile, sign-in methods, sign out, delete). */}
      {identity ? (
        <Reveal index={1}><View style={{ marginTop: spacing.lg }}><AccountHeader mode="open" onPress={() => router.push('/account')} /></View></Reveal>
      ) : null}

      <LoyaltyCard />

      <Reveal index={2}>
      <PressableScale scaleTo={0.98} onPress={() => router.push('/bookings')} accessibilityRole="button" style={{ marginTop: spacing.md, minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line }}>
        <T variant="h3">{t('tabs.bookings')}</T>
        <Ionicons name="chevron-forward" size={20} color={colors.muted} />
      </PressableScale>
      </Reveal>

      <Reveal index={3}>
      <PressableScale scaleTo={0.98} onPress={() => router.push('/support')} accessibilityRole="button" style={{ marginTop: spacing.md, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line }}>
        <Ionicons name="chatbubbles-outline" size={22} color={colors.primaryInk} />
        <View style={{ flex: 1 }}>
          <T variant="h3">{t('support.title')}</T>
          <T variant="small" color={colors.inkSoft}>{t('support.entry_sub')}</T>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.muted} />
      </PressableScale>
      </Reveal>

      <T variant="label" color={colors.muted} style={{ marginTop: spacing.xl }}>{t('profile.language').toUpperCase()}</T>
      <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
        {SUPPORTED_LANGUAGES.map((l) => (
          <Chip key={l} label={LANGUAGE_NAMES[l]} selected={i18n.language === l} onPress={() => setLanguage(l)} />
        ))}
      </View>

      <T variant="label" color={colors.muted} style={{ marginTop: spacing.xl }}>{t('profile.currency').toUpperCase()}</T>
      <PressableScale
        onPress={() => router.push('/currency')}
        accessibilityRole="button"
        accessibilityLabel={t('currency.title')}
        scaleTo={0.99}
        style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface }}
      >
        <Ionicons name="cash-outline" size={22} color={colors.primaryInk} />
        <T variant="h3" style={{ flex: 1 }}>{shown === 'ETB' ? t('currency.etb_name') : currencyName(currencyInfo(shown), i18n.language)}</T>
        <T color={colors.muted}>{shown}</T>
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
      </PressableScale>
      {shown !== 'ETB' ? <T variant="small" color={colors.muted} style={{ marginTop: spacing.sm }}>{t('profile.currency_note', { cur: shown })}</T> : null}

      <View style={{ marginTop: spacing.xl, flexDirection: 'row', gap: spacing.lg }}>
        <Pressable accessibilityRole="link" onPress={() => Linking.openURL(publicSiteUrl + '/privacy')}><T variant="small" color={colors.muted} style={{ textDecorationLine: 'underline' }}>{t('account.privacy_link')}</T></Pressable>
        <Pressable accessibilityRole="link" onPress={() => Linking.openURL(publicSiteUrl + '/terms')}><T variant="small" color={colors.muted} style={{ textDecorationLine: 'underline' }}>{t('account.terms_link')}</T></Pressable>
      </View>

      <View style={{ marginTop: spacing.xl }}>
        {identity ? null : <Button variant="secondary" title={t('bookings.sign_in')} onPress={() => router.push('/signin')} />}
      </View>

      {isMockApi ? (
        <View style={{ marginTop: spacing.xxl, gap: spacing.sm }}>
          <Badge tone="warning" icon="⚠" label={`SIMULATED · ${t('profile.demo')}`} />
          {api.demo && identity ? (
            <>
              <Button variant="secondary" title={t('profile.demo_expire')} onPress={() => api.demo?.expireAccessToken()} />
              <Button variant="ghost" title={t('profile.demo_revoke')} onPress={() => api.demo?.revokeRefreshToken()} />
            </>
          ) : null}
        </View>
      ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
