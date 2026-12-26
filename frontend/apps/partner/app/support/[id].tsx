import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { ApiError } from '@bookdan/api-client';
import { useTranslation } from '@bookdan/i18n';
import { Badge, Button, EmptyState, T, colors, radius, spacing } from '@bookdan/ui';
import { api } from '../../src/api';
import { confirmAction } from '../../src/confirm';
import { StaleNotice } from '../../src/StaleNotice';
import { HeaderBand } from '../../src/HeaderBand';
import { useAuth } from '../../src/auth';
import { Field } from '../../src/Field';
import { statusTone } from '../../src/support';

/** One request: the conversation, a reply box while it is open, and a way to close it. */
export default function SupportThread() {
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const token = useAuth((s) => s.token);
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({ queryKey: ['support', id], queryFn: () => api.getSupportTicket(id), enabled: !!token && !!id, refetchOnMount: 'always', refetchInterval: 30_000 });
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ['support'] });
    } catch (e) {
      setError(t(e instanceof ApiError && e.code === 'INVALID_STATE' ? 'support.closed_note' : e instanceof ApiError && e.code === 'NETWORK' ? 'results.offline_body' : 'results.error_body'));
    } finally {
      setBusy(false);
    }
  }

  const ticket = q.data;
  const offline = q.error instanceof ApiError && q.error.code === 'NETWORK';
  return (
    <View style={{ flex: 1 }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <HeaderBand
          compact
          title={ticket?.subject ?? t('support.title')}
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/support'))}
          right={ticket ? <Badge tone={statusTone(ticket.status)} label={t(`support.status_${ticket.status}`)} /> : null}
        />
        {!ticket && q.isError ? (
          // The request could not be loaded and there is no copy: an error with a way to try again, not a spinner that never ends.
          <EmptyState icon="⚠️" title={t(offline ? 'results.offline_title' : 'results.error_title')} body={t(offline ? 'results.offline_body' : 'support.load_failed')} actionLabel={t('common.retry')} onAction={() => q.refetch()} />
        ) : !ticket ? (
          <ActivityIndicator style={{ marginTop: spacing.xxl }} color={colors.primary} />
        ) : (
          <ScrollView
            contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl }}
            keyboardShouldPersistTaps="handled"
            refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => q.refetch()} tintColor={colors.primary} />}
          >
            {q.isError ? <StaleNotice error={q.error} onRetry={() => q.refetch()} offlineBody={t('results.offline_body')} /> : null}
            {ticket.booking_code ? <T variant="small" color={colors.muted}>{t('support.about_booking', { code: ticket.booking_code })}</T> : null}
            {(ticket.messages ?? []).map((m, i) => {
              // This is the hotel's own conversation with BOOKADDIS: what the hotel wrote is "You" (the server signs it "hotel"; requests from before that
              // say "guest"), and what BOOKADDIS wrote is "Support".
              const mine = m.role !== 'support';
              return (
                <View
                  key={i}
                  style={{
                    alignSelf: mine ? 'flex-end' : 'flex-start',
                    maxWidth: '88%',
                    padding: spacing.md,
                    borderRadius: radius.md,
                    backgroundColor: mine ? colors.primarySoft : colors.surface,
                    borderWidth: 1,
                    borderColor: mine ? colors.primarySoft : colors.line,
                  }}
                >
                  <T variant="label" color={colors.muted}>{mine ? t('support.you') : t('support.support')}</T>
                  <T style={{ marginTop: 2 }}>{m.body}</T>
                </View>
              );
            })}

            {ticket.status === 'closed' ? (
              <View>
                {ticket.outcome ? <Badge tone={ticket.outcome === 'rejected' || ticket.outcome === 'withdrawn' ? 'neutral' : 'success'} label={t(`support.outcome_${ticket.outcome}`)} /> : null}
                <T color={colors.inkSoft} style={{ marginTop: spacing.sm }}>{t('support.closed_note')}</T>
                <Button title={t('support.new_request')} onPress={() => router.replace('/support/new')} style={{ marginTop: spacing.md }} />
              </View>
            ) : (
              <View>
                <Field label={t('support.reply_label')} value={reply} onChangeText={setReply} maxLength={2000} multiline textAlignVertical="top" style={{ minHeight: 96, paddingTop: spacing.md }} />
                {error ? <T color={colors.danger} style={{ marginTop: spacing.sm }}>✕ {error}</T> : null}
                <Button
                  title={t('support.reply')}
                  loading={busy}
                  disabled={reply.trim().length === 0}
                  onPress={() => run(async () => { await api.replySupportTicket(ticket.id, reply.trim()); setReply(''); })}
                  style={{ marginTop: spacing.md }}
                />
                {ticket.kind === 'dispute' ? <T variant="small" color={colors.muted} style={{ marginTop: spacing.md }}>{t('support.withdraw_note')}</T> : null}
                <Button
                  variant="ghost"
                  title={ticket.kind === 'dispute' ? t('support.withdraw') : t('support.close')}
                  // confirmAction asks with the system alert on a phone and the browser's confirm box on the web, where Alert shows nothing.
                  onPress={() => confirmAction({
                    title: ticket.kind === 'dispute' ? t('support.withdraw') : t('support.close'),
                    body: t('support.close_confirm_body'),
                    confirm: ticket.kind === 'dispute' ? t('support.withdraw') : t('support.close'),
                    cancel: t('common.cancel'),
                    destructive: true,
                    onConfirm: () => run(() => api.closeSupportTicket(ticket.id)),
                  })}
                  style={{ marginTop: spacing.xs }}
                />
              </View>
            )}
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}
