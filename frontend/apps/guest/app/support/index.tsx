import { useQuery } from '@tanstack/react-query';
import { Redirect, useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from 'react-native';
import { useTranslation } from '@bookdan/i18n';
import { Badge, Button, EmptyState, ScreenHeader, T, colors, radius, spacing } from '@bookdan/ui';
import { api } from '../../src/api';
import { useAuth } from '../../src/auth';
import { statusTone } from '../../src/support';

/** The guest's requests to support, newest activity first. */
export default function SupportList() {
  const { t } = useTranslation();
  const router = useRouter();
  const token = useAuth((s) => s.token);
  const list = useQuery({ queryKey: ['support'], queryFn: () => api.listSupportTickets(), enabled: !!token, refetchOnMount: 'always' });
  if (!token) return <Redirect href={{ pathname: '/signin', params: { next: '/support' } }} />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader compact title={t('support.title')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} backLabel={t('common.back')} />
      {list.isPending ? (
        <ActivityIndicator style={{ marginTop: spacing.xxl }} color={colors.primary} />
      ) : (
        <FlatList
          data={list.data ?? []}
          keyExtractor={(x) => x.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
          refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => list.refetch()} tintColor={colors.primary} colors={[colors.primary]} />}
          ListHeaderComponent={<Button icon="add" title={t('support.new_request')} onPress={() => router.push('/support/new')} />}
          ListEmptyComponent={list.isError
            ? <EmptyState icon="⚠️" title={t('support.title')} body={t('support.load_failed')} actionLabel={t('common.retry')} onAction={() => list.refetch()} />
            : <EmptyState icon="💬" title={t('support.title')} body={t('support.empty')} />}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/support/[id]', params: { id: item.id } })}
              style={{ padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, gap: spacing.xs }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm }}>
                <T variant="h3" style={{ flex: 1 }} numberOfLines={1}>{item.subject}</T>
                <Badge tone={statusTone(item.status)} label={t(`support.status_${item.status}`)} />
              </View>
              {item.booking_code ? <T variant="small" color={colors.muted}>{t('support.about_booking', { code: item.booking_code })}</T> : null}
              {item.preview ? <T variant="small" color={colors.inkSoft} numberOfLines={2}>{item.preview}</T> : null}
            </Pressable>
          )}
        />
      )}
    </View>
  );
}
