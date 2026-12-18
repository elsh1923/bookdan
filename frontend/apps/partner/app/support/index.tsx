import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from 'react-native';
import { ApiError } from '@bookdan/api-client';
import { useTranslation } from '@bookdan/i18n';
import { Badge, Button, EmptyState, T, colors, radius, spacing } from '@bookdan/ui';
import { api } from '../../src/api';
import { HeaderBand } from '../../src/HeaderBand';
import { StaleNotice } from '../../src/StaleNotice';
import { useAuth } from '../../src/auth';
import { statusTone } from '../../src/support';

/** The hotel's requests to support, newest activity first. */
export default function SupportList() {
  const { t } = useTranslation();
  const router = useRouter();
  const token = useAuth((s) => s.token);
  const list = useQuery({ queryKey: ['support'], queryFn: () => api.listSupportTickets(), enabled: !!token, refetchOnMount: 'always' });
  const offline = list.error instanceof ApiError && list.error.code === 'NETWORK';

  return (
    <View style={{ flex: 1 }}>
      <HeaderBand compact title={t('support.title')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings'))} />
      {list.isPending ? (
        <ActivityIndicator style={{ marginTop: spacing.xxl }} color={colors.primary} />
      ) : list.isError && !list.data ? (
        // Nothing on the phone to show: say why, instead of "No requests yet", which would be untrue.
        <EmptyState icon="⚠️" title={t(offline ? 'results.offline_title' : 'results.error_title')} body={t(offline ? 'results.offline_body' : 'support.load_failed')} actionLabel={t('common.retry')} onAction={() => list.refetch()} />
      ) : (
        <FlatList
          data={list.data ?? []}
          keyExtractor={(x) => x.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
          refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => list.refetch()} tintColor={colors.primary} />}
          ListHeaderComponent={
            <View style={{ gap: spacing.md }}>
              {list.isError ? <StaleNotice error={list.error} onRetry={() => list.refetch()} offlineBody={t('results.offline_body')} /> : null}
              <Button icon="add" title={t('support.new_request')} onPress={() => router.push('/support/new')} />
            </View>
          }
          ListEmptyComponent={<EmptyState icon="💬" title={t('support.title')} body={t('support.empty')} />}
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
