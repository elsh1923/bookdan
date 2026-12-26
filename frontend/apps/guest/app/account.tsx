import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { Redirect, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { PriceAlertRow } from '../src/PriceAlertRow';
import { ApiError } from '@bookdan/api-client';
import { useTranslation } from '@bookdan/i18n';
import { maskId } from '@bookdan/domain';
import { PressableScale, ScreenHeader, T, colors, radius, shadow, spacing } from '@bookdan/ui';
import { AccountHeader } from '../src/AccountHeader';
import { api, publicSiteUrl } from '../src/api';
import { useAuth } from '../src/auth';
import { confirmAction } from '../src/confirm';
import { useProfile } from '../src/queries';
import { signOutAndWipe } from '../src/session';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** One line in a group: an icon, a title, an optional line under it, and an arrow when it opens another screen. */
function Row({ icon, title, sub, onPress, danger, action, last }: { icon: IconName; title: string; sub?: string; onPress: () => void; danger?: boolean; action?: boolean; last?: boolean }) {
  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.hairline }}
    >
      <Ionicons name={icon} size={22} color={danger ? colors.danger : colors.ink} />
      <View style={{ flex: 1 }}>
        <T variant="h3" color={danger ? colors.danger : colors.ink}>{title}</T>
        {sub ? <T variant="small" color={colors.inkSoft} numberOfLines={1}>{sub}</T> : null}
      </View>
      {danger || action ? null : <Ionicons name="chevron-forward" size={20} color={colors.primaryInk} />}
    </PressableScale>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <T variant="label" color={colors.muted} style={{ marginTop: spacing.xl, marginBottom: spacing.sm }}>{title.toUpperCase()}</T>
      <View style={[{ borderRadius: radius.lg, backgroundColor: colors.surface, overflow: 'hidden' }, shadow.card]}>{children}</View>
    </>
  );
}

/** My account: who is signed in, editing the profile, the guest's trips, sign-in settings, signing out and deleting the account. */
export default function Account() {
  const { t } = useTranslation();
  const router = useRouter();
  const token = useAuth((s) => s.token);
  const profile = useProfile(!!token);
  // Set while signing out, so the screen does not send the guest to sign-in on its way out.
  const [leaving, setLeaving] = useState(false);
  // The answer to "Sign out of all other devices": how many were signed out, or what went wrong.
  const [deleteError, setDeleteError] = useState<string | null>(null); // why closing the account did not work, under its row
  const [others, setOthers] = useState<{ busy: boolean; done: string | null; error: string | null }>({ busy: false, done: null, error: null });

  if (leaving) return null;
  if (!token) return <Redirect href={{ pathname: '/signin', params: { next: '/account' } }} />;

  const close = () => (router.canGoBack() ? router.back() : router.replace('/profile'));
  const go = (href: Href) => router.push(href);

  // confirmAction, not Alert.alert: on the web Alert shows nothing, so the tap did nothing there.
  const signOut = () =>
    confirmAction({
      title: t('account.sign_out_title'),
      body: t('account.sign_out_body'),
      confirm: t('auth.sign_out'),
      cancel: t('common.cancel'),
      destructive: true,
      onConfirm: async () => {
        setLeaving(true);
        await signOutAndWipe();
        close(); // back to the Profile tab underneath, which now offers to sign in
      },
    });

  // Every other phone and browser is signed out; this one stays signed in. Asked first, then the result is shown under the row.
  const signOutOthers = () =>
    confirmAction({
      title: t('account.sign_out_others_title'),
      body: t('account.sign_out_others_body'),
      confirm: t('account.sign_out_others_confirm'),
      cancel: t('common.cancel'),
      destructive: true,
      onConfirm: async () => {
        setOthers({ busy: true, done: null, error: null });
        try {
          const { revoked } = await api.logoutOtherDevices();
          setOthers({ busy: false, error: null, done: revoked > 0 ? t('account.sign_out_others_done', { count: revoked }) : t('account.sign_out_others_none') });
        } catch (e) {
          setOthers({ busy: false, done: null, error: e instanceof ApiError && e.code === 'NETWORK' ? t('results.offline_body') : t('results.error_body') });
        }
      },
    });

  // Closing the account is permanent, so it asks first and says what goes and what stays. confirmAction, not Alert.alert: on the web
  // Alert shows nothing, so the tap did nothing there. For the same reason a failure is shown on the screen, under the row.
  const askDelete = () => {
    setDeleteError(null);
    confirmAction({
      title: t('account.delete_title'),
      body: t('account.delete_body'),
      confirm: t('account.delete_confirm'),
      cancel: t('common.cancel'),
      destructive: true,
      onConfirm: async () => {
        try {
          await api.deleteAccount();
          setLeaving(true);
          await signOutAndWipe();
          close(); // back to the Profile tab underneath, which now offers to sign in
        } catch (e) {
          setDeleteError(
            e instanceof ApiError && e.code === 'ACTIVE_BOOKINGS' ? t('account.delete_active')
              : e instanceof ApiError && e.code === 'NETWORK' ? t('results.offline_body')
              : t('account.delete_failed'),
          );
        }
      },
    });
  };

  const details = profile.data ? `${t(`idType.${profile.data.id_type}`)} ${maskId(profile.data.id_last4)}` : t('profile.add_id');
  const version = Constants.expoConfig?.version;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader compact title={t('account.title')} onBack={close} backLabel={t('common.back')} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xxl }}>
        <AccountHeader mode="edit" onPress={() => go('/guest-details')} />

        <Group title={t('account.trips')}>
          <Row icon="briefcase-outline" title={t('bookings.title')} sub={t('account.bookings_sub')} onPress={() => router.navigate('/bookings')} />
          <Row icon="heart-outline" title={t('account.saved')} sub={t('account.saved_sub')} onPress={() => router.navigate('/wishlist')} />
          <Row icon="chatbubbles-outline" title={t('support.title')} sub={t('support.entry_sub')} onPress={() => go('/support')} last />
        </Group>

        <Group title={t('account.settings')}>
          <PriceAlertRow />
          <Row icon="id-card-outline" title={t('profile.my_details')} sub={details} onPress={() => go('/guest-details')} />
          <Row icon="key-outline" title={t('link.title')} sub={t('link.entry_sub')} onPress={() => go('/sign-in-methods')} />
          <Row icon="phone-portrait-outline" title={t('account.sign_out_others')} sub={others.busy ? t('common.loading') : t('account.sign_out_others_sub')} onPress={others.busy ? () => {} : signOutOthers} action />
          <Row icon="log-out-outline" title={t('auth.sign_out')} onPress={signOut} action last />
        </Group>
        {others.done ? <T accessibilityLiveRegion="polite" color={colors.success} style={{ marginTop: spacing.sm }}>✓ {others.done}</T> : null}
        {others.error ? <T accessibilityLiveRegion="polite" color={colors.danger} style={{ marginTop: spacing.sm }}>✕ {others.error}</T> : null}

        <View style={[{ marginTop: spacing.xl, borderRadius: radius.lg, backgroundColor: colors.surface, overflow: 'hidden' }, shadow.card]}>
          <Row icon="trash-outline" title={t('account.delete')} onPress={askDelete} danger last />
        </View>
        {deleteError ? <T accessibilityLiveRegion="polite" color={colors.danger} style={{ marginTop: spacing.sm }}>✕ {deleteError}</T> : null}

        <View style={{ marginTop: spacing.xl, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, alignItems: 'center' }}>
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL(publicSiteUrl + '/privacy')}><T variant="small" color={colors.muted} style={{ textDecorationLine: 'underline' }}>{t('account.privacy_link')}</T></Pressable>
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL(publicSiteUrl + '/terms')}><T variant="small" color={colors.muted} style={{ textDecorationLine: 'underline' }}>{t('account.terms_link')}</T></Pressable>
          {version ? <T variant="small" color={colors.muted}>{t('account.version', { version })}</T> : null}
        </View>
      </ScrollView>
    </View>
  );
}
