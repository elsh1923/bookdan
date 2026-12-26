import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { ApiError } from '@bookdan/api-client';
import { CHAT_MAX_LENGTH } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { ChatThread, EmptyState, ScreenHeader, colors, spacing } from '@bookdan/ui';
import { api } from '../../src/api';
import { useAuth } from '../../src/auth';
import { shortDateTime } from '../../src/format';

/** The chat with the hotel about one booking. It asks for new messages every few seconds while it is open. */
export default function BookingChat() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const months = i18n.t('months.short', { returnObjects: true }) as unknown as string[];
  const token = useAuth((s) => s.token);
  const { id } = useLocalSearchParams<{ id: string }>();
  const booking = useQuery({ queryKey: ['booking', id], queryFn: () => api.getBooking(id), enabled: !!token && !!id });
  const chat = useQuery({ queryKey: ['chat', id], queryFn: () => api.getChat(id), enabled: !!token && !!id, refetchOnMount: 'always', refetchInterval: 10_000 });
  const count = chat.data?.messages.length ?? 0;
  // Opening the chat marks the hotel's messages read: the booking and the list must stop showing them as new.
  useEffect(() => {
    if (!count) return;
    qc.invalidateQueries({ queryKey: ['booking', id] });
    qc.invalidateQueries({ queryKey: ['bookings'] });
  }, [count, id, qc]);
  if (!token) return <Redirect href={{ pathname: '/signin', params: { next: `/chat/${encodeURIComponent(id ?? '')}` } }} />;

  async function send(text: string): Promise<string | null> {
    try {
      await api.sendChatMessage(id, text);
      await chat.refetch();
      return null;
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      if (code === 'CHAT_CLOSED') chat.refetch();
      return t(code === 'CHAT_CLOSED' ? 'chat.closed' : code === 'CHAT_FULL' ? 'chat.full' : code === 'NETWORK' ? 'results.offline_body' : 'chat.failed');
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        compact
        title={booking.data?.property_name ?? t('chat.title')}
        onBack={() => (router.canGoBack() ? router.back() : router.replace({ pathname: '/booking/[id]', params: { id } }))}
        backLabel={t('common.back')}
      />
      {!chat.data && chat.isError ? (
        <EmptyState icon="⚠️" title={t('chat.title')} body={t('chat.load_failed')} actionLabel={t('common.retry')} onAction={() => chat.refetch()} />
      ) : !chat.data ? (
        <ActivityIndicator style={{ marginTop: spacing.xxl }} color={colors.primary} />
      ) : (
        <ChatThread
          mine="guest"
          messages={chat.data.messages}
          canSend={chat.data.can_send}
          maxLength={CHAT_MAX_LENGTH}
          formatTime={(at) => shortDateTime(at, months)}
          quickReplies={[t('chat.quick_late'), t('chat.quick_checkin'), t('chat.quick_directions')]}
          labels={{ you: t('chat.you'), them: t('chat.hotel'), input: t('chat.input'), send: t('chat.send'), empty: t('chat.empty_guest'), closed: t('chat.closed'), privacy: t('chat.privacy') }}
          onSend={send}
        />
      )}
    </View>
  );
}
