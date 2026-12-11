import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { ApiError } from '@bookdan/api-client';
import { normalizeEmail, normalizeEthiopianPhone, passwordProblem, retryAfterSeconds, type Identity, type IdentityType, type MyIdentities } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { Button, ScreenHeader, T, colors, dark, radius, spacing } from '@bookdan/ui';
import { api } from '../src/api';
import { useAuth } from '../src/auth';
import { authMessage, passwordMessage } from '../src/authErrors';
import { Field } from '../src/Field';
import { getGoogleIdToken, googleSignInAvailable } from '../src/google';
import { PasswordField } from '../src/PasswordField';
import { sentAtFromServer, useResendWait } from '../src/useResendWait';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** One sign-in method: what it is, its value (or "Not added"), and a button to add or change it. */
function MethodRow({ icon, label, value, done, action }: { icon: IconName; label: string; value: string; done: boolean; action?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64, paddingHorizontal: spacing.md, marginTop: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface }}>
      <Ionicons name={icon} size={22} color={colors.primaryInk} />
      <View style={{ flex: 1, minWidth: 96 }}>
        <T variant="label" color={colors.muted} numberOfLines={1}>{label.toUpperCase()}</T>
        <T variant="h3" numberOfLines={1}>{value}</T>
      </View>
      {action ?? (done ? <Ionicons name="checkmark-circle" size={22} color={colors.success} accessibilityLabel={value} /> : null)}
    </View>
  );
}

/**
 * Sign-in methods. A guest can add a phone number to an email account (or the other way round), so their bookings follow them whichever they use. When the
 * number or address already has its own account, the guest is asked before the two are merged. A password and a Google account can be added here too.
 */
export default function SignInMethods() {
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const token = useAuth((s) => s.token);
  const methods = useQuery({ queryKey: ['identities'], queryFn: () => api.getIdentities(), enabled: !!token });

  const [adding, setAdding] = useState<IdentityType | null>(null);
  const [text, setText] = useState('');
  const [sent, setSent] = useState<Identity | null>(null); // set once the code was sent
  const [code, setCode] = useState('');
  const [mergeAsk, setMergeAsk] = useState<{ bookings: number | null } | null>(null); // set when the other account would have to be merged
  const [editingPassword, setEditingPassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [wrongCurrent, setWrongCurrent] = useState(false); // the current password was wrong: said under that field
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const wait = useResendWait(sentAt);

  if (!token) return <Redirect href={{ pathname: '/signin', params: { next: '/sign-in-methods' } }} />;

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  function reset() {
    setAdding(null); setText(''); setSent(null); setCode(''); setMergeAsk(null); setError(null); setSentAt(null);
    setEditingPassword(false); setCurrentPassword(''); setNewPassword(''); setWrongCurrent(false);
  }
  const saved = (res: MyIdentities) => qc.setQueryData(['identities'], res);

  async function sendLinkCode(id: Identity, again: boolean) {
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      await api.sendLinkCode(id);
      setSent(id);
      setSentAt(Date.now());
      if (again) {
        setCode('');
        setNote(t('auth.resent'));
      }
    } catch (e) {
      const s = e instanceof ApiError && e.code === 'TOO_MANY_REQUESTS' ? retryAfterSeconds(e.details) : null;
      if (s) {
        setSent(id);
        setSentAt(sentAtFromServer(s));
      }
      setError(authMessage(t, e, 'link'));
    } finally {
      setBusy(false);
    }
  }

  function sendCode() {
    if (!adding) return;
    const value = adding === 'phone' ? normalizeEthiopianPhone(text) : normalizeEmail(text);
    if (!value) return setError(t(adding === 'phone' ? 'auth.invalid_phone' : 'auth.invalid_email'));
    void sendLinkCode({ type: adding, value }, false);
  }

  async function confirm(merge: boolean) {
    if (!sent) return;
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      const res = await api.confirmLink(sent, code.trim(), merge);
      // Another account's bookings may have arrived: everything cached about this account is out of date.
      await qc.invalidateQueries();
      saved(res);
      setNote(t(res.merged ? 'link.merged' : 'link.done'));
      reset();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'IDENTITY_IN_USE') {
        const n = (e.details as { bookings?: unknown } | undefined)?.bookings;
        setMergeAsk({ bookings: typeof n === 'number' ? n : null });
      } else setError(authMessage(t, e, 'link'));
    } finally {
      setBusy(false);
    }
  }

  async function savePassword() {
    const had = !!methods.data?.has_password;
    const problem = passwordProblem(newPassword);
    setWrongCurrent(false);
    if (problem) return setError(passwordMessage(t, problem));
    setError(null);
    setBusy(true);
    try {
      saved(await api.setPassword(had ? { current_password: currentPassword, new_password: newPassword } : { new_password: newPassword }));
      reset();
      setNote(t(had ? 'link.password_changed' : 'link.password_added'));
    } catch (e) {
      setWrongCurrent(e instanceof ApiError && e.code === 'WRONG_PASSWORD');
      setError(authMessage(t, e, e instanceof ApiError && e.code === 'TOO_MANY_REQUESTS' ? 'password' : 'link'));
    } finally {
      setBusy(false);
    }
  }

  async function linkGoogle() {
    reset();
    setNote(null);
    setBusy(true);
    try {
      const outcome = await getGoogleIdToken();
      if ('cancelled' in outcome) return;
      saved(await api.linkGoogle(outcome.idToken));
      setNote(t('link.google_linked_done'));
    } catch (e) {
      setError(authMessage(t, e, 'link'));
    } finally {
      setBusy(false);
    }
  }

  const start = (fn: () => void) => () => { reset(); setNote(null); fn(); };
  const d = methods.data;
  const phoneBlocked = !!d && !d.phone_available;
  const googleOffered = !!d && !d.google_linked && d.google_available && googleSignInAvailable;
  const idle = !adding && !sent && !editingPassword;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title={t('link.title')} onBack={close} backLabel={t('common.back')}>
        <T color={dark.textSoft} style={{ marginTop: spacing.xs }}>{t('link.intro')}</T>
      </ScreenHeader>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xxl }} keyboardShouldPersistTaps="handled">

          {d ? (
            <>
              <MethodRow icon="mail-outline" label={t('auth.email')} value={d.email ?? t('link.not_added')} done={!!d.email}
                action={d.email ? undefined : <Button variant="secondary" title={t('link.add')} onPress={start(() => setAdding('email'))} />} />
              <MethodRow icon="call-outline" label={t('auth.phone')} value={d.phone ?? t('link.not_added')} done={!!d.phone}
                action={d.phone || phoneBlocked ? undefined : <Button variant="secondary" title={t('link.add')} onPress={start(() => setAdding('phone'))} />} />
              {phoneBlocked && !d.phone ? <T variant="small" color={colors.muted} style={{ marginTop: spacing.sm }}>{t('link.phone_off')}</T> : null}
              <MethodRow icon="key-outline" label={t('link.password_row')} value={t(d.has_password ? 'link.password_set' : 'link.password_none')} done={d.has_password}
                action={<Button variant="secondary" title={t(d.has_password ? 'link.change' : 'link.add')} onPress={start(() => setEditingPassword(true))} />} />
              {d.google_linked || googleOffered ? (
                <MethodRow icon="logo-google" label={t('link.google_row')} value={t(d.google_linked ? 'link.google_linked' : 'link.not_added')} done={d.google_linked}
                  action={googleOffered ? <Button variant="secondary" title={t('link.google_link')} onPress={linkGoogle} loading={busy && idle} /> : undefined} />
              ) : null}
            </>
          ) : methods.isError ? (
            <View style={{ marginTop: spacing.lg }}>
              <T color={colors.inkSoft}>{t('results.error_body')}</T>
              <Button variant="secondary" title={t('common.retry')} onPress={() => methods.refetch()} style={{ marginTop: spacing.md }} />
            </View>
          ) : (
            <T color={colors.muted} style={{ marginTop: spacing.lg }}>{t('common.loading')}</T>
          )}

          {note ? <T color={colors.success} style={{ marginTop: spacing.lg }}>✓ {note}</T> : null}
          {error && idle ? <T variant="small" color={colors.danger} style={{ marginTop: spacing.lg }}>✕ {error}</T> : null}

          {editingPassword && d ? (
            <View style={{ marginTop: spacing.xl }}>
              <T variant="h3">{t(d.has_password ? 'link.password_change' : 'link.password_add')}</T>
              {d.has_password ? (
                <PasswordField label={t('link.current_password')} value={currentPassword} onChangeText={setCurrentPassword} error={wrongCurrent ? error : null} />
              ) : null}
              <PasswordField newPassword label={t('auth.new_password')} hint={t('auth.new_password_hint')} value={newPassword} onChangeText={setNewPassword} error={wrongCurrent ? null : error} onSubmitEditing={savePassword} />
              <Button title={t('auth.set_password_save')} onPress={savePassword} loading={busy} disabled={!newPassword || (d.has_password && !currentPassword)} style={{ marginTop: spacing.xl }} />
              <Button variant="ghost" title={t('common.cancel')} onPress={reset} style={{ marginTop: spacing.sm }} />
            </View>
          ) : null}

          {adding && !sent ? (
            <>
              {adding === 'phone' ? (
                <Field key="phone" label={t('auth.phone')} value={text} onChangeText={setText} placeholder={t('auth.phone_placeholder')} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" error={error} onSubmitEditing={sendCode} />
              ) : (
                <Field key="email" label={t('auth.email')} value={text} onChangeText={setText} placeholder={t('auth.email_placeholder')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" error={error} onSubmitEditing={sendCode} />
              )}
              <Button title={t('auth.send_code')} onPress={sendCode} loading={busy} style={{ marginTop: spacing.xl }} />
              <Button variant="ghost" title={t('common.cancel')} onPress={reset} style={{ marginTop: spacing.sm }} />
            </>
          ) : null}

          {sent && !mergeAsk ? (
            <>
              <T color={colors.inkSoft} style={{ marginTop: spacing.xl }}>{t('auth.code_sent', { to: sent.value })}</T>
              <Field label={t('auth.code')} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" autoComplete="sms-otp" textContentType="oneTimeCode" maxLength={6} error={error} onSubmitEditing={() => confirm(false)} />
              <Button title={t('auth.verify')} onPress={() => confirm(false)} loading={busy} disabled={code.length < 6} style={{ marginTop: spacing.xl }} />
              <Button variant="ghost" title={wait > 0 ? t('auth.resend_in', { seconds: wait }) : t('auth.resend')} onPress={() => sendLinkCode(sent, true)} disabled={busy || wait > 0} style={{ marginTop: spacing.sm }} />
              <Button variant="ghost" title={t('common.cancel')} onPress={reset} style={{ marginTop: spacing.sm }} />
            </>
          ) : null}

          {mergeAsk ? (
            <View style={{ marginTop: spacing.xl, padding: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.primarySoft }}>
              <T variant="h3">{t('link.merge_title')}</T>
              <T color={colors.inkSoft} style={{ marginTop: spacing.sm }}>{mergeAsk.bookings === null ? t('link.merge_body_plain') : t('link.merge_body', { count: mergeAsk.bookings })}</T>
              {error ? <T variant="small" color={colors.danger} style={{ marginTop: spacing.sm }}>✕ {error}</T> : null}
              <Button title={t('link.merge_yes')} onPress={() => confirm(true)} loading={busy} style={{ marginTop: spacing.lg }} />
              <Button variant="ghost" title={t('common.cancel')} onPress={reset} style={{ marginTop: spacing.sm }} />
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
