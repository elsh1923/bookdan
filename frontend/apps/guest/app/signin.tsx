import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { ApiError } from '@bookdan/api-client';
import { normalizeEmail, normalizeEthiopianPhone, type Identity, type IdentityType } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { Badge, Button, Chip, ScreenHeader, T, colors, dark, spacing } from '@bookdan/ui';
import { api, isMockApi } from '../src/api';
import { useAuth } from '../src/auth';
import { Field } from '../src/Field';

export default function SignIn() {
  const { t } = useTranslation();
  const router = useRouter();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const signIn = useAuth((s) => s.signIn);

  const [method, setMethod] = useState<IdentityType>('phone');
  const [text, setText] = useState('');
  const [identity, setIdentity] = useState<Identity | null>(null); // set once the code was sent
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  function switchMethod(m: IdentityType) {
    if (m === method) return;
    setMethod(m);
    setText('');
    setError(null);
  }

  async function sendCode() {
    const value = method === 'phone' ? normalizeEthiopianPhone(text) : normalizeEmail(text);
    if (!value) return setError(t(method === 'phone' ? 'auth.invalid_phone' : 'auth.invalid_email'));
    await request({ type: method, value }, false);
  }

  async function request(id: Identity, again: boolean) {
    setError(null);
    setResent(false);
    setBusy(true);
    try {
      await api.requestOtp(id);
      setIdentity(id);
      if (again) {
        setCode('');
        setResent(true);
      }
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'NETWORK' ? t('results.offline_body') : e instanceof ApiError && e.code === 'PHONE_SIGNIN_OFF' ? t('auth.phone_off') : e instanceof ApiError && e.code === 'SEND_FAILED' ? t('auth.send_failed') : e instanceof ApiError && e.code === 'TOO_MANY_REQUESTS' ? t('auth.too_many') : t('results.error_body'));
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    if (!identity) return;
    setError(null);
    setResent(false);
    setBusy(true);
    try {
      const res = await api.verifyOtp(identity, code.trim());
      signIn({ token: res.token, refresh_token: res.refresh_token }, res.identity);
      if (next) router.replace(next as Href);
      else close();
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'INVALID_OTP' ? t('auth.invalid_code_resend') : t('results.error_body'));
    } finally {
      setBusy(false);
    }
  }

  const emailMode = (identity?.type ?? method) === 'email';

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title={t('auth.title')} onBack={close} backLabel={t('common.back')}>
        <T color={dark.textSoft} style={{ marginTop: spacing.xs }}>{t(emailMode ? 'auth.subtitle_email' : 'auth.subtitle')}</T>
      </ScreenHeader>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xxl }} keyboardShouldPersistTaps="handled">

          {identity === null ? (
            <>
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg }}>
                <Chip label={t('auth.method_phone')} selected={method === 'phone'} onPress={() => switchMethod('phone')} />
                <Chip label={t('auth.method_email')} selected={method === 'email'} onPress={() => switchMethod('email')} />
              </View>

              {method === 'phone' ? (
                <Field
                  key="phone"
                  label={t('auth.phone')}
                  value={text}
                  onChangeText={setText}
                  placeholder={t('auth.phone_placeholder')}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                  error={error}
                  onSubmitEditing={sendCode}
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
                  textContentType="emailAddress"
                  error={error}
                  onSubmitEditing={sendCode}
                />
              )}
              <Button title={t('auth.send_code')} onPress={sendCode} loading={busy} style={{ marginTop: spacing.xl }} />
            </>
          ) : (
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
                error={error}
                onSubmitEditing={verify}
              />
              <Button title={t('auth.verify')} onPress={verify} loading={busy} disabled={code.length < 6} style={{ marginTop: spacing.xl }} />
              {resent ? <T variant="small" color={colors.success} style={{ marginTop: spacing.md, textAlign: 'center' }}>✓ {t('auth.resent')}</T> : null}
              <Button variant="ghost" title={t('auth.resend')} onPress={() => request(identity, true)} disabled={busy} style={{ marginTop: spacing.sm }} />
              <Button
                variant="ghost"
                title={t(identity.type === 'email' ? 'auth.change_email' : 'auth.change_number')}
                onPress={() => { setIdentity(null); setCode(''); setError(null); setResent(false); }}
                style={{ marginTop: spacing.sm }}
              />
            </>
          )}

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
