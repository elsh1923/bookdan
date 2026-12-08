import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { useTranslation } from '@bookdan/i18n';
import { PressableScale, T, colors, radius, shadow, spacing } from '@bookdan/ui';
import { api } from './api';
import { useAuth } from './auth';
import { useProfile } from './queries';

/** Up to two letters for the round picture: the first letter of the first and last name, or of the email. */
export function initials(name: string | null | undefined, fallback: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length > 0) return (words.length > 1 ? words[0][0] + words[words.length - 1][0] : words[0][0]).toUpperCase();
  const f = (fallback ?? '').trim();
  return f && !f.startsWith('+') ? f[0].toUpperCase() : '';
}

/**
 * The signed-in guest at a glance: a round picture with their initials, their name and how they sign in.
 * On the Profile tab it opens the account page; on the account page it offers "Edit profile".
 */
export function AccountHeader({ onPress, mode }: { onPress: () => void; mode: 'open' | 'edit' }) {
  const { t } = useTranslation();
  const identity = useAuth((s) => s.identity);
  const profile = useProfile(!!identity);
  // Both ways of signing in (email and phone), as the server has them; until then, the one used on this phone.
  const methods = useQuery({ queryKey: ['identities'], queryFn: () => api.getIdentities(), enabled: !!identity, staleTime: 60_000 });
  const email = methods.data?.email ?? (identity?.type === 'email' ? identity.value : null);
  const phone = methods.data?.phone ?? (identity?.type === 'phone' ? identity.value : null);
  const name = profile.data?.full_name?.trim() || null;
  const letters = initials(name, email);

  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={mode === 'edit' ? t('account.edit_profile') : t('account.open')}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface }, shadow.card]}
    >
      <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary }}>
        {letters ? <T variant="h2" color={colors.onPrimary}>{letters}</T> : <Ionicons name="person" size={30} color={colors.onPrimary} />}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="h2" numberOfLines={1} color={name ? colors.ink : colors.muted}>{name ?? t('account.add_name')}</T>
        {mode === 'edit' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="pencil" size={14} color={colors.primaryInk} />
            <T variant="small" color={colors.primaryInk} style={{ fontWeight: '700' }}>{t('account.edit_profile')}</T>
          </View>
        ) : null}
        {email ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="mail-outline" size={14} color={colors.muted} />
            <T variant="small" color={colors.inkSoft} numberOfLines={1} style={{ flex: 1 }}>{email}</T>
          </View>
        ) : null}
        {phone ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="call-outline" size={14} color={colors.muted} />
            <T variant="small" color={colors.inkSoft} numberOfLines={1}>{phone}</T>
          </View>
        ) : null}
      </View>
      {mode === 'open' ? <Ionicons name="chevron-forward" size={20} color={colors.muted} /> : null}
    </PressableScale>
  );
}
