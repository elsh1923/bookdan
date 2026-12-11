import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { ApiError } from '@bookdan/api-client';
import { ID_TYPES, maskId, normalizeIdNumber, type IdType } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { Button, Chip, ScreenHeader, T, colors, dark, radius, spacing } from '@bookdan/ui';
import { api } from '../src/api';
import { useAuth } from '../src/auth';
import { Field } from '../src/Field';
import { useProfile } from '../src/queries';
import { usePrefs } from '../src/store';

// Hotels receive the nationality as typed, so the quick pick is stored in English whatever the app's language.
const ETHIOPIAN = 'Ethiopian';
const isEthiopian = (s: string) => s.trim().toLowerCase() === ETHIOPIAN.toLowerCase();

/**
 * The guest's name, ID and nationality. They enter it once; when they request a room, the hotel receives a copy and
 * sees it in the partner app. The app never gets the full number back after saving: only the last four characters,
 * so changing the ID means typing it again.
 */
export default function GuestDetails() {
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const token = useAuth((s) => s.token);
  const profile = useProfile(!!token);
  const draftName = usePrefs((s) => s.draftGuestName); // the name typed at checkout before the guest came here

  const [fullName, setFullName] = useState('');
  const [idType, setIdType] = useState<IdType>('national_id');
  const [idNumber, setIdNumber] = useState('');
  const [nationality, setNationality] = useState(ETHIOPIAN);
  const [otherNationality, setOtherNationality] = useState(false); // "Other" picked: the guest types it
  const [errors, setErrors] = useState<{ name?: string; id?: string; nationality?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  // Fill in what the guest saved before (the ID number is never sent back, so that field stays empty). With nothing saved yet, start
  // from the name they typed at checkout.
  const filled = useRef(false);
  useEffect(() => {
    if (filled.current || !profile.isSuccess) return;
    filled.current = true;
    if (!profile.data) {
      setFullName((n) => n || draftName.trim());
      return;
    }
    setFullName(profile.data.full_name);
    setIdType(profile.data.id_type);
    setNationality(profile.data.nationality);
    setOtherNationality(!isEthiopian(profile.data.nationality));
  }, [profile.isSuccess, profile.data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!token) return <Redirect href={{ pathname: '/signin', params: { next: '/guest-details' } }} />;

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  async function save() {
    const next: typeof errors = {};
    if (fullName.trim().length < 2) next.name = t('details.name_required');
    // With an ID already saved, an empty number keeps it (same ID type only): editing the name does not mean typing the ID again.
    const keepId = !!profile.data && idNumber.trim() === '' && idType === profile.data.id_type;
    const normalized = keepId ? '' : normalizeIdNumber(idNumber);
    if (normalized === null) next.id = t('details.invalid_id');
    if (nationality.trim().length < 2) next.nationality = t('details.nationality_required');
    setErrors(next);
    if (Object.keys(next).length > 0 || normalized === null) return;

    setBusy(true);
    try {
      await api.saveProfile({ full_name: fullName.trim(), id_type: idType, id_number: normalized, nationality: nationality.trim() });
      setIdNumber(''); // gone from this screen as soon as it is saved
      await qc.invalidateQueries({ queryKey: ['profile'] });
      close();
    } catch (e) {
      const key =
        e instanceof ApiError && e.code === 'NETWORK' ? 'results.offline_body'
          : e instanceof ApiError && e.code === 'INVALID_ID' ? 'details.invalid_id'
          : 'results.error_body';
      setErrors({ form: t(key) });
    } finally {
      setBusy(false);
    }
  }

  function pickNationality(other: boolean) {
    setOtherNationality(other);
    setNationality(other ? (isEthiopian(nationality) ? '' : nationality) : ETHIOPIAN);
    setErrors((e) => ({ ...e, nationality: undefined }));
  }

  // The first tap explains what removing does (bookings keep the hotel's copy); the button in that card removes.
  async function remove() {
    setBusy(true);
    try {
      await api.deleteProfile();
      await qc.invalidateQueries({ queryKey: ['profile'] });
      close();
    } catch {
      setErrors({ form: t('results.error_body') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title={t('details.title')} onBack={close} backLabel={t('common.cancel')} backIcon="close">
        <T color={dark.textSoft} style={{ marginTop: spacing.xs }}>{t('details.subtitle')}</T>
      </ScreenHeader>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xxl }} keyboardShouldPersistTaps="handled">

          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.primarySoft }}>
            <Ionicons name="lock-closed-outline" size={20} color={colors.primaryInk} />
            <T variant="small" color={colors.primaryInk} style={{ flex: 1 }}>{t('details.privacy')}</T>
          </View>

          {profile.isError ? (
            <View accessibilityLiveRegion="polite" style={{ marginTop: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.dangerSoft }}>
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Ionicons name="cloud-offline-outline" size={20} color={colors.danger} />
                <T variant="small" color={colors.danger} style={{ flex: 1 }}>{t('details.load_failed')}</T>
              </View>
              <Button variant="secondary" icon="refresh" title={t('common.retry')} onPress={() => profile.refetch()} loading={profile.isFetching} style={{ marginTop: spacing.sm }} />
            </View>
          ) : null}

          {profile.data ? (
            <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', marginTop: spacing.md }}>
              <Ionicons name="checkmark-circle" size={20} color={colors.success} />
              <T variant="small" color={colors.success} style={{ flex: 1 }}>
                {t('details.saved_as', { type: t(`idType.${profile.data.id_type}`), masked: maskId(profile.data.id_last4) })}
              </T>
            </View>
          ) : null}

          <Field label={t('details.full_name')} hint={t('details.full_name_hint')} value={fullName} onChangeText={setFullName} autoCapitalize="words" autoComplete="name" textContentType="name" error={errors.name} />

          <T variant="label" color={colors.muted} style={{ marginTop: spacing.lg }}>{t('details.id_type').toUpperCase()}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
            {ID_TYPES.map((it) => (
              <Chip key={it} label={t(`idType.${it}`)} selected={idType === it} onPress={() => setIdType(it)} />
            ))}
          </View>

          <Field
            label={t('details.id_number')}
            hint={profile.data ? (idType === profile.data.id_type ? t('details.id_number_keep') : t('details.id_number_new_type')) : t('details.id_number_hint')}
            value={idNumber}
            onChangeText={setIdNumber}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            spellCheck={false}
            importantForAutofill="no"
            error={errors.id}
          />

          <T variant="label" color={colors.muted} style={{ marginTop: spacing.lg }}>{t('details.nationality').toUpperCase()}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
            <Chip label={t('details.nationality_ethiopian')} selected={!otherNationality} onPress={() => pickNationality(false)} />
            <Chip label={t('details.nationality_other')} selected={otherNationality} onPress={() => pickNationality(true)} />
          </View>
          {otherNationality ? (
            <Field label={t('details.nationality')} hint={t('details.nationality_other_hint')} value={nationality} onChangeText={setNationality} autoCapitalize="words" autoComplete="off" error={errors.nationality} />
          ) : errors.nationality ? (
            <T variant="small" color={colors.danger} style={{ marginTop: spacing.xs }}>✕ {errors.nationality}</T>
          ) : null}

          {errors.form ? (
            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.dangerSoft }}>
              <Ionicons name="alert-circle-outline" size={20} color={colors.danger} />
              <T variant="small" color={colors.danger} style={{ flex: 1 }}>{errors.form}</T>
            </View>
          ) : null}

          <Button title={t('details.save')} icon="shield-checkmark-outline" onPress={save} loading={busy} style={{ marginTop: spacing.xl }} />
          {profile.data && !confirmRemove ? (
            <Button variant="ghost" title={t('details.remove')} onPress={() => setConfirmRemove(true)} disabled={busy} style={{ marginTop: spacing.sm }} />
          ) : null}
          {profile.data && confirmRemove ? (
            <View accessibilityLiveRegion="polite" style={{ marginTop: spacing.lg, padding: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.dangerSoft }}>
              <T variant="h3">{t('details.remove_title')}</T>
              <T color={colors.inkSoft} style={{ marginTop: spacing.xs }}>{t('details.remove_body')}</T>
              <Button variant="secondary" icon="trash-outline" title={t('details.remove_yes')} onPress={remove} loading={busy} style={{ marginTop: spacing.md }} />
              <Button variant="ghost" title={t('common.cancel')} onPress={() => setConfirmRemove(false)} disabled={busy} style={{ marginTop: spacing.xs }} />
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
