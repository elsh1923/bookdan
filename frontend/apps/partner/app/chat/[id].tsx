import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { ApiError } from '@bookdan/api-client';
import { CHAT_MAX_LENGTH } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { ChatThread, EmptyState, colors, spacing } from '@bookdan/ui';
import { api } from '../../src/api';
import { shortDateTime } from '../../src/format';
import { HeaderBand } from '../../src/HeaderBand';
import { usePartnerBooking } from '../../src/queries';

/** The chat with the guest about one booking. It asks for new messages every few seconds while it is open. */
export default function GuestChat() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const months = i18n.t('months.short', { returnObjects: true }) as unknown as string[];
  const { id } = useLocalSearchParams<{ id: string }>();
  const { query: booking } = usePartnerBooking(id);
  const chat = useQuery({ queryKey: ['chat', id], queryFn: () => api.getChat(id), enabled: !!id, refetchOnMount: 'always', refetchInterval: 10_000 });
  const count = chat.data?.messages.length ?? 0;
  // Opening the chat marks the guest's messages read: the lists must stop showing them as new.
  useEffect(() => {
    if (count) qc.invalidateQueries({ queryKey: ['inbox'] });
  }, [count, qc]);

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
      <HeaderBand
        compact
        eyebrow={booking.data?.reference}
        title={booking.data?.guest_name ?? t('chat.title')}
        onBack={() => (router.canGoBack() ? router.back() : router.replace({ pathname: '/booking/[id]', params: { id } }))}
        backLabel={t('common.back')}
      />
      {!chat.data && chat.isError ? (
        <EmptyState icon="⚠️" title={t('chat.title')} body={t('chat.load_failed')} actionLabel={t('common.retry')} onAction={() => chat.refetch()} />
      ) : !chat.data ? (
        <ActivityIndicator style={{ marginTop: spacing.xxl }} color={colors.primary} />
      ) : (
        <ChatThread
          mine="hotel"
          messages={chat.data.messages}
          canSend={chat.data.can_send}
          maxLength={CHAT_MAX_LENGTH}
          formatTime={(at) => shortDateTime(at, months)}
          quickReplies={[t('chat.quick_expecting'), t('chat.quick_arrival_time'), t('chat.quick_call')]}
          labels={{ you: t('chat.you'), them: t('chat.guest'), input: t('chat.input'), send: t('chat.send'), empty: t('chat.empty_hotel'), closed: t('chat.closed'), privacy: t('chat.privacy') }}
          onSend={send}
        />
      )}
    </View>
  );
}
