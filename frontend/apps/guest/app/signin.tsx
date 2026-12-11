import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { ApiError, type SignIn as SignInResult } from '@bookdan/api-client';
import { normalizeEmail, normalizeEthiopianPhone, passwordProblem, retryAfterSeconds, safeNext, type Identity, type IdentityType } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { Badge, Button, Chip, ScreenHeader, T, colors, dark, radius, spacing } from '@bookdan/ui';
import { api, isMockApi } from '../src/api';
import { useAuth } from '../src/auth';
import { authMessage, passwordMessage } from '../src/authErrors';
import { Field } from '../src/Field';
import { DEMO_GOOGLE_EMAIL, getGoogleIdToken, googleSignInAvailable } from '../src/google';
import { PasswordField } from '../src/PasswordField';
import { sentAtFromServer, useResendWait } from '../src/useResendWait';

type Way = 'code' | 'password';

/**
 * Sign in: Continue with Google, a one-time code (sent by text or email), or a password for those who set one. After a code sign-in the
 * guest may add a password for next time; "Forgot password?" sets a new one with a code. ?next= says where to go afterwards (only a path
 * inside the app is followed).
 */
export default function SignIn() {
  const { t } = useTranslation();
  const router = useRouter();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const signIn = useAuth((s) => s.signIn);

  const [way, setWay] = useState<Way>('code');
  const [method, setMethod] = useState<IdentityType>('phone');
  const [text, setText] = useState('');
  const [password, setPassword] = useState('');
  const [identity, setIdentity] = useState<Identity | null>(null); // set once a code was sent
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetting, setResetting] = useState(false); // "Forgot password?"
  const [offerPassword, setOfferPassword] = useState(false); // after a code sign-in, for an account without a password
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [google, setGoogle] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const wait = useResendWait(sentAt);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  function finish() {
    const target = safeNext(next);
    if (target) router.replace(target as Href);
    else close();
  }
  function done(res: SignInResult) {
    signIn({ token: res.token, refresh_token: res.refresh_token }, res.identity);
  }

  function clearStep() {
    setIdentity(null); setCode(''); setNewPassword(''); setError(null); setNote(null); setSentAt(null);
  }
  function switchMethod(m: IdentityType) {
    if (m === method) return;
    setMethod(m); setText(''); setError(null);
  }
  function switchWay(w: Way) {
    if (w === way) return;
    setWay(w); setPassword(''); setError(null); setNote(null);
  }
  function typed(): Identity | null {
    const value = method === 'phone' ? normalizeEthiopianPhone(text) : normalizeEmail(text);
    if (!value) {
      setError(t(method === 'phone' ? 'auth.invalid_phone' : 'auth.invalid_email'));
      return null;
    }
    return { type: method, value };
  }

  async function run(fn: () => Promise<void>, context: 'code' | 'password' | 'google') {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(authMessage(t, e, context));
    } finally {
      setBusy(false);
    }
  }

  // ---- one-time codes (signing in, and setting a new password)

  async function request(id: Identity, again: boolean) {
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      await api.requestOtp(id);
      setIdentity(id);
      setSentAt(Date.now());
      if (again) {
        setCode('');
        setNote(t('auth.resent'));
      }
    } catch (e) {
      // A code was sent moments ago (another tap, or coming back to this screen): carry on with that one and count down.
      const s = e instanceof ApiError && e.code === 'TOO_MANY_REQUESTS' ? retryAfterSeconds(e.details) : null;
      if (s) {
        setIdentity(id);
        setSentAt(sentAtFromServer(s));
      }
      setError(authMessage(t, e, 'code'));
    } finally {
      setBusy(false);
    }
  }

  function sendCode() {
    const id = typed();
    if (id) void request(id, false);
  }

  const verify = () =>
    run(async () => {
      if (!identity) return;
      const res = await api.verifyOtp(identity, code.trim());
      done(res);
      if (res.has_password) finish();
      else {
        setOfferPassword(true);
        setError(null);
      }
    }, 'code');

  // ---- passwords

  const loginWithPassword = () =>
    run(async () => {
      const id = typed();
      if (!id) return;
      if (!password) return setError(t('auth.bad_credentials'));
      done(await api.loginWithPassword(id, password));
      finish();
    }, 'password');

  const savePassword = () =>
    run(async () => {
      const problem = passwordProblem(newPassword);
      if (problem) return setError(passwordMessage(t, problem));
      await api.setPassword({ new_password: newPassword });
      setNote(t('auth.password_saved'));
      finish();
    }, 'password');

  const resetPassword = () =>
    run(async () => {
      if (!identity) return;
      const problem = passwordProblem(newPassword);
      if (problem) return setError(passwordMessage(t, problem));
      await api.resetPassword(identity, code.trim(), newPassword);
      // The reset signed the account out everywhere; sign in here with the new password at once.
      try {
        done(await api.loginWithPassword(identity, newPassword));
        finish();
      } catch {
        setResetting(false);
        clearStep();
        setWay('password');
        setNote(t('auth.reset_done'));
      }
    }, 'code');

  // ---- Google

  async function continueWithGoogle() {
    setGoogle({ busy: true, error: null });
    try {
      const outcome = await getGoogleIdToken();
      if ('cancelled' in outcome) return setGoogle({ busy: false, error: null }); // the person closed Google's page
      done(await api.signInWithGoogle(outcome.idToken));
      setGoogle({ busy: false, error: null });
      finish();
    } catch (e) {
      setGoogle({ busy: false, error: authMessage(t, e, 'google') });
    }
  }

  const emailMode = (identity?.type ?? method) === 'email';
  const resendTitle = wait > 0 ? t('auth.resend_in', { seconds: wait }) : t('auth.resend');

  const identityInput = method === 'phone' ? (
    <Field
      key="phone"
      label={t('auth.phone')}
      value={text}
      onChangeText={setText}
      placeholder={t('auth.phone_placeholder')}
      keyboardType="phone-pad"
      autoComplete="tel"
      textContentType="telephoneNumber"
      error={way === 'code' || resetting ? error : null}
      onSubmitEditing={way === 'code' || resetting ? sendCode : undefined}
    />
  ) : (
    <Field
      key="email"
      label={t('auth.email')}
      value={text}
      onChangeText={setText}
      placeholder={t('auth.email_placeholder')}
      keyboardType="email-address"
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete="email"
      textContentType={way === 'password' ? 'username' : 'emailAddress'}
      error={way === 'code' || resetting ? error : null}
      onSubmitEditing={way === 'code' || resetting ? sendCode : undefined}
    />
  );

  const methodChips = (
    <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg }}>
      <Chip label={t('auth.method_phone')} selected={method === 'phone'} onPress={() => switchMethod('phone')} />
      <Chip label={t('auth.method_email')} selected={method === 'email'} onPress={() => switchMethod('email')} />
    </View>
  );

  const codeEntry = identity ? (
    <>
      <T color={colors.inkSoft} style={{ marginTop: spacing.xl }}>{t('auth.code_sent', { to: identity.value })}</T>
      <Field
        label={t('auth.code')}
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        autoComplete="sms-otp"
        textContentType="oneTimeCode"
        maxLength={6}
        error={resetting ? null : error}
        onSubmitEditing={resetting ? undefined : verify}
      />
    </>
  ) : null;

  const resendButtons = identity ? (
    <>
      {note ? <T variant="small" color={colors.success} style={{ marginTop: spacing.md, textAlign: 'center' }}>✓ {note}</T> : null}
      <Button
        variant="ghost"
        title={resendTitle}
        onPress={() => request(identity, true)}
        disabled={busy || wait > 0}
        style={{ marginTop: spacing.sm }}
      />
    </>
  ) : null;

  let body: React.ReactNode;
  if (offerPassword) {
    // Signed in with a code: offer a password for next time (optional).
    body = (
      <View style={{ marginTop: spacing.xl, padding: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface }}>
        <T variant="h3">{t('auth.set_password_title')}</T>
        <T color={colors.inkSoft} style={{ marginTop: spacing.sm }}>{t('auth.set_password_body')}</T>
        <PasswordField newPassword label={t('auth.new_password')} hint={t('auth.new_password_hint')} value={newPassword} onChangeText={setNewPassword} error={error} onSubmitEditing={savePassword} />
        <Button title={t('auth.set_password_save')} onPress={savePassword} loading={busy} disabled={!newPassword} style={{ marginTop: spacing.xl }} />
        <Button variant="ghost" title={t('auth.set_password_skip')} onPress={finish} disabled={busy} style={{ marginTop: spacing.sm }} />
      </View>
    );
  } else if (resetting) {
    body = (
      <>
        <T variant="h3" style={{ marginTop: spacing.lg }}>{t('auth.reset_title')}</T>
        <T color={colors.inkSoft} style={{ marginTop: spacing.xs }}>{t('auth.reset_intro')}</T>
        {identity === null ? (
          <>
            {methodChips}
            {identityInput}
            <Button title={t('auth.send_code')} onPress={sendCode} loading={busy} style={{ marginTop: spacing.xl }} />
          </>
        ) : (
          <>
            {codeEntry}
            <PasswordField newPassword label={t('auth.new_password')} hint={t('auth.new_password_hint')} value={newPassword} onChangeText={setNewPassword} error={error} onSubmitEditing={resetPassword} />
            <Button title={t('auth.reset_save')} onPress={resetPassword} loading={busy} disabled={code.length < 6 || !newPassword} style={{ marginTop: spacing.xl }} />
            {resendButtons}
          </>
        )}
        <Button variant="ghost" title={t('auth.back_to_sign_in')} onPress={() => { setResetting(false); clearStep(); }} style={{ marginTop: spacing.sm }} />
      </>
    );
  } else if (identity) {
    body = (
      <>
        {codeEntry}
        <Button title={t('auth.verify')} onPress={verify} loading={busy} disabled={code.length < 6} style={{ marginTop: spacing.xl }} />
        {resendButtons}
        <Button
          variant="ghost"
          title={t(identity.type === 'email' ? 'auth.change_email' : 'auth.change_number')}
          onPress={clearStep}
          style={{ marginTop: spacing.sm }}
        />
      </>
    );
  } else {
    body = (
      <>
        {googleSignInAvailable ? (
          <>
            <Button variant="secondary" icon="logo-google" title={t('auth.google')} onPress={continueWithGoogle} loading={google.busy} disabled={busy} style={{ marginTop: spacing.lg }} />
            {google.error ? <T variant="small" color={colors.danger} style={{ marginTop: spacing.sm }}>✕ {google.error}</T> : null}
            {isMockApi ? <T variant="small" color={colors.muted} style={{ marginTop: spacing.xs, textAlign: 'center' }}>{t('auth.google_demo', { email: DEMO_GOOGLE_EMAIL })}</T> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.lg }}>
              <View style={{ flex: 1, height: 1, backgroundColor: colors.line }} />
              <T variant="small" color={colors.muted}>{t('auth.or')}</T>
              <View style={{ flex: 1, height: 1, backgroundColor: colors.line }} />
            </View>
          </>
        ) : null}

        <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg }}>
          <Chip label={t('auth.method_code')} selected={way === 'code'} onPress={() => switchWay('code')} />
          <Chip label={t('auth.method_password')} selected={way === 'password'} onPress={() => switchWay('password')} />
        </View>
        {methodChips}
        {identityInput}

        {way === 'code' ? (
          <Button title={t('auth.send_code')} onPress={sendCode} loading={busy} style={{ marginTop: spacing.xl }} />
        ) : (
          <>
            <PasswordField label={t('auth.password')} placeholder={t('auth.password_placeholder')} value={password} onChangeText={setPassword} error={error} onSubmitEditing={loginWithPassword} />
            {note ? <T variant="small" color={colors.success} style={{ marginTop: spacing.md }}>✓ {note}</T> : null}
            <Button title={t('auth.sign_in')} onPress={loginWithPassword} loading={busy} disabled={!text || !password} style={{ marginTop: spacing.xl }} />
            <Button variant="ghost" title={t('auth.forgot_password')} onPress={() => { clearStep(); setResetting(true); }} style={{ marginTop: spacing.sm }} />
          </>
        )}
      </>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title={t('auth.title')} onBack={close} backLabel={t('common.back')}>
        {way === 'code' && !resetting && !offerPassword ? (
          <T color={dark.textSoft} style={{ marginTop: spacing.xs }}>{t(emailMode ? 'auth.subtitle_email' : 'auth.subtitle')}</T>
        ) : null}
      </ScreenHeader>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xxl }} keyboardShouldPersistTaps="handled">
          {body}

          {isMockApi ? (
            <View style={{ marginTop: spacing.xl, gap: spacing.sm }}>
              <Badge tone="warning" icon="⚠" label="SIMULATED" />
              <T variant="small" color={colors.inkSoft}>{t(emailMode ? 'auth.demo_hint_email' : 'auth.demo_hint')}</T>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
