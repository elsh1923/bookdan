import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { ApiError } from '@bookdan/api-client';
import { useTranslation } from '@bookdan/i18n';
import { Badge, Button, EmptyState, ScreenHeader, T, colors, radius, spacing } from '@bookdan/ui';
import { api } from '../../src/api';
import { useAuth } from '../../src/auth';
import { Field } from '../../src/Field';
import { statusTone } from '../../src/support';

/** One request: the conversation, a reply box while it is open, and a way to close it. */
export default function SupportThread() {
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const token = useAuth((s) => s.token);
  const { id, sent } = useLocalSearchParams<{ id: string; sent?: string }>();
  const q = useQuery({ queryKey: ['support', id], queryFn: () => api.getSupportTicket(id), enabled: !!token && !!id, refetchOnMount: 'always', refetchInterval: 30_000 });
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [askWithdraw, setAskWithdraw] = useState(false);
  if (!token) return <Redirect href={{ pathname: '/signin', params: { next: `/support/${encodeURIComponent(id ?? '')}` } }} />;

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
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScreenHeader
          compact
          title={ticket?.subject ?? t('support.title')}
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/support'))}
          backLabel={t('common.back')}
          right={ticket ? <Badge tone={statusTone(ticket.status)} label={t(`support.status_${ticket.status}`)} /> : null}
        />
        {!ticket && q.isError ? (
          <EmptyState icon="⚠️" title={t('support.title')} body={t('support.load_failed')} actionLabel={t('common.retry')} onAction={() => q.refetch()} />
        ) : !ticket ? (
          <ActivityIndicator style={{ marginTop: spacing.xxl }} color={colors.primary} />
        ) : (
          <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl }} keyboardShouldPersistTaps="handled">
            {ticket.booking_code ? <T variant="small" color={colors.muted}>{t('support.about_booking', { code: ticket.booking_code })}</T> : null}
            {(ticket.messages ?? []).map((m, i) => (
              <View
                key={i}
                style={{
                  alignSelf: m.role === 'guest' ? 'flex-end' : 'flex-start',
                  maxWidth: '88%',
                  padding: spacing.md,
                  borderRadius: radius.md,
                  backgroundColor: m.role === 'guest' ? colors.primarySoft : colors.surface,
                  borderWidth: 1,
                  borderColor: m.role === 'guest' ? colors.primarySoft : colors.line,
                }}
              >
                <T variant="label" color={colors.muted}>{m.role === 'hotel' ? t('support.hotel') : m.role === 'support' ? t('support.support') : t('support.you')}</T>
                <T style={{ marginTop: 2 }}>{m.body}</T>
              </View>
            ))}

            {sent === '1' && ticket.status === 'open' ? (
              <T variant="small" color={colors.success}>✓ {t('support.sent')}</T>
            ) : null}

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
                {askWithdraw ? (
                  // Withdrawing cannot be undone (no second dispute for the booking): ask first.
                  <View style={{ marginTop: spacing.md, padding: spacing.lg, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.danger, backgroundColor: colors.dangerSoft }}>
                    <T variant="h3" color={colors.danger}>{t('support.withdraw_confirm')}</T>
                    <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
                      <Button variant="secondary" title={t('support.withdraw_keep')} onPress={() => setAskWithdraw(false)} disabled={busy} style={{ flex: 1 }} />
                      <Button title={t('support.withdraw_yes')} loading={busy} onPress={() => run(() => api.closeSupportTicket(ticket.id))} style={{ flex: 1 }} />
                    </View>
                  </View>
                ) : (
                  <Button
                    variant="ghost"
                    title={ticket.kind === 'dispute' ? t('support.withdraw') : t('support.close')}
                    onPress={() => (ticket.kind === 'dispute' ? setAskWithdraw(true) : run(() => api.closeSupportTicket(ticket.id)))}
                    style={{ marginTop: spacing.xs }}
                  />
                )}
              </View>
            )}
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}
