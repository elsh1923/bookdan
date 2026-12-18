import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { ApiError } from '@bookdan/api-client';
import { LANGUAGE_NAMES, SUPPORTED_LANGUAGES, useTranslation } from '@bookdan/i18n';
import { Badge, Button, Chip, PressableScale, Reveal, T, colors, radius, spacing } from '@bookdan/ui';
import { HeaderBand } from '../../src/HeaderBand';
import { api, isMockApi } from '../../src/api';
import { AlertsChecklist } from '../../src/AlertsChecklist';
import { AlertPreferences } from '../../src/AlertPreferences';
import { useAuth } from '../../src/auth';
import { confirmAction } from '../../src/confirm';
import { useInbox } from '../../src/queries';
import { hotelHeading } from '../../src/hotelHeading';
import { endSession } from '../../src/session';
import { usePrefs } from '../../src/store';

export default function Settings() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const identity = useAuth((s) => s.identity);
  const setLanguage = usePrefs((s) => s.setLanguage);
  const notOwner = usePrefs((s) => s.owner) === false; // receptionists cannot read reviews
  const inbox = useInbox();
  const router = useRouter();
  // Signing out of the other phones and browsers: asked first, then the result is shown under the button.
  const [others, setOthers] = useState<{ busy: boolean; done: string | null; error: string | null }>({ busy: false, done: null, error: null });

  const signOut = () =>
    confirmAction({
      title: t('partner.sign_out_title'),
      body: t('partner.sign_out_body'),
      confirm: t('partner.sign_out'),
      cancel: t('common.cancel'),
      destructive: true,
      onConfirm: () => { endSession(); },
    });

  const signOutOthers = () =>
    confirmAction({
      title: t('partner.sign_out_others_title'),
      body: t('partner.sign_out_others_body'),
      confirm: t('partner.sign_out_others_confirm'),
      cancel: t('common.cancel'),
      destructive: true,
      onConfirm: async () => {
        setOthers({ busy: true, done: null, error: null });
        try {
          const { revoked } = await api.logoutOtherDevices();
          setOthers({ busy: false, error: null, done: revoked > 0 ? t('partner.sign_out_others_done', { count: revoked }) : t('partner.sign_out_others_none') });
        } catch (e) {
          setOthers({ busy: false, done: null, error: t(e instanceof ApiError && e.code === 'NETWORK' ? 'results.offline_body' : 'partner.sign_out_others_failed') });
        }
      },
    });

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl }}>
        <HeaderBand eyebrow={hotelHeading(inbox.data, t)} title={t('partner.settings_title')} />
        <View style={{ padding: spacing.lg }}>

        <Reveal index={1}>
          <T variant="label" color={colors.muted} style={{ marginTop: spacing.xl }}>{t('partner.hotel').toUpperCase()}</T>
          <T variant="h3" style={{ marginTop: spacing.xs }}>{hotelHeading(inbox.data, t) || '—'}</T>
        </Reveal>

        <PressableScale scaleTo={0.98} onPress={() => router.push('/support')} accessibilityRole="button" style={{ marginTop: spacing.xl, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line }}>
          <Ionicons name="chatbubbles-outline" size={22} color={colors.primaryInk} />
          <View style={{ flex: 1 }}>
            <T variant="h3">{t('support.title')}</T>
            <T variant="small" color={colors.inkSoft}>{t('support.entry_sub')}</T>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.muted} />
        </PressableScale>

        {notOwner ? null : <PressableScale scaleTo={0.98} onPress={() => router.push('/reviews')} accessibilityRole="button" style={{ marginTop: spacing.md, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line }}>
          <Ionicons name="star-outline" size={22} color={colors.primaryInk} />
          <View style={{ flex: 1 }}>
            <T variant="h3">{t('partner.reviews')}</T>
            <T variant="small" color={colors.inkSoft}>{t('partner.reviews_sub')}</T>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.muted} />
        </PressableScale>}

        <T variant="label" color={colors.muted} style={{ marginTop: spacing.xl }}>{t('partner.language').toUpperCase()}</T>
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
          {SUPPORTED_LANGUAGES.map((l) => (
            <Chip key={l} label={LANGUAGE_NAMES[l]} selected={i18n.language === l} onPress={() => setLanguage(l)} />
          ))}
        </View>

        <Reveal index={3}><AlertsChecklist /></Reveal>
        <Reveal index={4}><AlertPreferences /></Reveal>

        <View style={{ marginTop: spacing.xl }}>
          {identity ? <T color={colors.inkSoft}>{t('partner.signed_in_as', { who: identity.value })}</T> : null}
          <Button variant="secondary" icon="log-out-outline" title={t('partner.sign_out')} onPress={signOut} style={{ marginTop: spacing.sm }} />
          <Button variant="ghost" icon="phone-portrait-outline" title={t('partner.sign_out_others')} onPress={signOutOthers} loading={others.busy} style={{ marginTop: spacing.xs }} />
          <T variant="small" color={colors.muted} style={{ marginTop: spacing.xs }}>{t('partner.sign_out_others_sub')}</T>
          {others.done ? <T variant="small" accessibilityRole="alert" color={colors.success} style={{ marginTop: spacing.xs }}>✓ {others.done}</T> : null}
          {others.error ? <T variant="small" accessibilityRole="alert" color={colors.danger} style={{ marginTop: spacing.xs }}>✕ {others.error}</T> : null}
        </View>

        {isMockApi && api.demo ? (
          <View style={{ marginTop: spacing.xxl, gap: spacing.sm }}>
            <Badge tone="warning" icon="⚠" label={`SIMULATED · ${t('partner.demo')}`} />
            <Button
              variant="secondary"
              icon="add-circle-outline"
              title={t('partner.demo_add')}
              onPress={async () => {
                await api.demo?.addIncomingBooking();
                qc.invalidateQueries({ queryKey: ['inbox'] });
              }}
            />
            <Button variant="ghost" title={t('partner.demo_expire')} onPress={() => api.demo?.expireAccessToken()} />
            <Button variant="ghost" title={t('partner.demo_revoke')} onPress={() => api.demo?.revokeRefreshToken()} />
          </View>
        ) : null}
        </View>
      </ScrollView>
    </View>
  );
}
