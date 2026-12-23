import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { getLocales } from 'expo-localization';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { addDays, currencyInfo, currencyName, todayAddis } from '@bookdan/domain';
import { LANGUAGE_NAMES, SUPPORTED_LANGUAGES, pickLanguage, useTranslation, type Language } from '@bookdan/i18n';
import { MIN_TOUCH, PressableScale, Reveal, T, colors, dark, fonts, gradients, radius, shadow, spacing } from '@bookdan/ui';
import { usePrefs } from '../src/store';

/** A quiet, glassmorphic destination row inside the hero; tapping jumps straight to stays in that city. */
function DestinationRow({
  icon,
  name,
  line,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  name: string;
  line: string;
  onPress: () => void;
}) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${name} — ${line}`}
      scaleTo={0.985}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        minHeight: MIN_TOUCH,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm + 2,
      }}
    >
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 10,
          backgroundColor: 'rgba(255,255,255,0.07)',
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.12)',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={icon} size={16} color={dark.accent} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T variant="h3" color={dark.text} numberOfLines={1}>{name}</T>
        <T variant="label" color={dark.textSoft} numberOfLines={1} style={{ letterSpacing: 0.1 }}>{line}</T>
      </View>
      <Ionicons name="chevron-forward" size={16} color={dark.muted} />
    </PressableScale>
  );
}

/** One promise, cleanly aligned: a soft icon tile with its label underneath. */
function Point({ icon, label, ink, soft }: { icon: keyof typeof Ionicons.glyphMap; label: string; ink: string; soft: string }) {
  return (
    <View style={{ flex: 1, minWidth: 0, alignItems: 'center', gap: spacing.sm, paddingHorizontal: 2 }}>
      <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: soft, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: ink + '1F' }}>
        <Ionicons name={icon} size={21} color={ink} />
      </View>
      <T variant="small" color={colors.charcoal} style={{ textAlign: 'center', fontSize: 12, lineHeight: 17, fontFamily: fonts.medium, flexShrink: 1 }}>{label}</T>
    </View>
  );
}

/** The language switch: one rounded track, and a white thumb that slides to the language you pick. */
function LanguageSwitch({ current, onPick }: { current: Language; onPick: (l: Language) => void }) {
  const x = useRef(new Animated.Value(0)).current;
  const width = useRef(0);
  const [thumb, setThumb] = useState(0); // the width of one half of the track, in pixels
  const index = SUPPORTED_LANGUAGES.indexOf(current);
  const slide = (to: number) => Animated.spring(x, { toValue: to, useNativeDriver: Platform.OS !== 'web', friction: 9, tension: 90 }).start();
  useEffect(() => { slide(index * (width.current / SUPPORTED_LANGUAGES.length)); }, [index]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View
      onLayout={(e) => { width.current = e.nativeEvent.layout.width - 8; x.setValue(index * (width.current / SUPPORTED_LANGUAGES.length)); setThumb(width.current / SUPPORTED_LANGUAGES.length); }}
      style={{ flexDirection: 'row', padding: 4, borderRadius: radius.pill, backgroundColor: colors.fill, borderWidth: 1, borderColor: colors.line }}
    >
      <Animated.View
        pointerEvents="none"
        style={{ position: 'absolute', top: 4, bottom: 4, left: 4, width: thumb || 150, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.primary, transform: [{ translateX: x }], ...shadow.card }}
      />
      {SUPPORTED_LANGUAGES.map((l) => {
        const selected = current === l;
        return (
          <PressableScale key={l} onPress={() => onPick(l)} accessibilityRole="button" accessibilityState={{ selected }} scaleTo={0.98} style={{ flex: 1, alignItems: 'center', paddingVertical: 10 }}>
            <T style={{ fontFamily: l === 'am' ? fonts.bold : fonts.display, fontSize: 22, lineHeight: 26, color: selected ? colors.primaryInk : colors.muted }}>{l === 'am' ? 'ሰላም' : 'Hello'}</T>
            <T variant="small" color={selected ? colors.ink : colors.muted} style={{ fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 }}>{LANGUAGE_NAMES[l]}</T>
          </PressableScale>
        );
      })}
    </View>
  );
}

export default function Welcome() {
  const { t } = useTranslation();
  const router = useRouter();
  const { language, currency, setLanguage, finishOnboarding } = usePrefs();
  const current = language ?? pickLanguage(getLocales()[0]?.languageTag);
  const openCity = (city: string) => {
    const today = todayAddis();
    setLanguage(current);
    finishOnboarding();
    router.replace({ pathname: '/results', params: { q: city, in: today, out: addDays(today, 1), guests: '2' } });
  };

  return (
    <View style={{ flex: 1, backgroundColor: dark.bg }}>
      <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
        {/* Minimalist architectural hero: deep navy gradient, editorial headline, and a quiet glass destination index. */}
        <LinearGradient colors={gradients.header} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ overflow: 'hidden', paddingBottom: spacing.xl + 28 }}>
          <View pointerEvents="none" style={{ position: 'absolute', width: 340, height: 340, borderRadius: 170, borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)', right: -120, top: -90 }} />
          <View pointerEvents="none" style={{ position: 'absolute', width: 260, height: 260, borderRadius: 130, backgroundColor: 'rgba(224,90,71,0.08)', right: -80, top: -40 }} />

          <SafeAreaView edges={['top']} style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Image source={require('../assets/icon.png')} accessibilityLabel="BOOKADDIS" style={{ width: 34, height: 34, borderRadius: 10 }} />
              <T style={{ fontFamily: fonts.display, fontSize: 23, lineHeight: 28, color: dark.text, letterSpacing: 0.4 }}>BOOKADDIS</T>
            </View>

            <View style={{ width: 28, height: 2, borderRadius: 1, backgroundColor: colors.primary, marginTop: spacing.lg }} />
            <T variant="display" color={dark.text} style={{ marginTop: spacing.sm + 2 }}>{t('welcome.title')}</T>
            <T color={dark.textSoft} style={{ marginTop: spacing.xs }}>{t('welcome.subtitle')}</T>

            <View
              style={{
                marginTop: spacing.lg,
                borderRadius: radius.lg,
                backgroundColor: 'rgba(255,255,255,0.05)',
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.12)',
                overflow: 'hidden',
              }}
            >
              <DestinationRow icon="business-outline" name={t('welcome.city_addis')} line={t('welcome.city_addis_line')} onPress={() => openCity('Addis Ababa')} />
              <View style={{ height: 1, backgroundColor: 'rgba(255,255,255,0.08)', marginHorizontal: spacing.md }} />
              <DestinationRow icon="water-outline" name={t('welcome.city_bahir')} line={t('welcome.city_bahir_line')} onPress={() => openCity('Bahir Dar')} />
              <View style={{ height: 1, backgroundColor: 'rgba(255,255,255,0.08)', marginHorizontal: spacing.md }} />
              <DestinationRow icon="compass-outline" name={t('welcome.city_lalibela')} line={t('welcome.city_lalibela_line')} onPress={() => openCity('Lalibela')} />
            </View>
          </SafeAreaView>
        </LinearGradient>

        {/* Clean setup sheet: trust highlights, language, currency, and primary call to action. */}
        <View style={{ flex: 1, marginTop: -28, backgroundColor: colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: spacing.lg, paddingTop: spacing.xl, gap: spacing.lg }}>
          <Reveal index={1}>
            <View style={{ flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.md, paddingHorizontal: spacing.sm, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, ...shadow.card }}>
              <Point icon="shield-checkmark-outline" label={t('welcome.point_verified')} ink={colors.accent} soft={colors.accentSoft} />
              <Point icon="wallet-outline" label={t('welcome.point_pay')} ink={colors.warning} soft={colors.warningSoft} />
              <Point icon="refresh-outline" label={t('welcome.point_cancel')} ink={colors.primaryInk} soft={colors.primarySoft} />
            </View>
          </Reveal>

          <Reveal index={3}>
            <T variant="label" color={colors.muted}>{t('welcome.language').toUpperCase()}</T>
            <View style={{ marginTop: spacing.sm }}>
              <LanguageSwitch current={current} onPick={setLanguage} />
            </View>

            <T variant="label" color={colors.muted} style={{ marginTop: spacing.lg }}>{t('welcome.currency').toUpperCase()}</T>
            <PressableScale
              onPress={() => router.push('/currency')}
              accessibilityRole="button"
              accessibilityLabel={t('currency.title')}
              scaleTo={0.985}
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm, padding: spacing.sm + 2, paddingRight: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface, ...shadow.card }}
            >
              {/* the currency's own sign, big, on a gradient tile */}
              <LinearGradient colors={['#14233B', '#1F3A66']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' }}>
                <T style={{ fontFamily: fonts.display, fontSize: 24, lineHeight: 28, color: '#FFFFFF' }}>{currency === 'ETB' ? 'Br' : currencyInfo(currency).symbol ?? currency}</T>
              </LinearGradient>
              <View style={{ flex: 1 }}>
                <T variant="h3" numberOfLines={1}>{currency === 'ETB' ? t('currency.etb_name') : currencyName(currencyInfo(currency), current)}</T>
                <T variant="small" color={colors.muted}>{currency}</T>
              </View>
              <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="swap-horizontal" size={17} color={colors.charcoal} />
              </View>
            </PressableScale>
          </Reveal>

          <Reveal index={4}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t('welcome.start')}
              scaleTo={0.97}
              onPress={() => {
                setLanguage(current);
                finishOnboarding();
                router.replace('/');
              }}
              style={{ borderRadius: radius.pill, overflow: 'hidden', ...shadow.button, shadowOpacity: 0.32, shadowRadius: 16 }}
            >
              <LinearGradient colors={['#EA6A56', '#C74430']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm }}>
                <T variant="h3" color="#FFFFFF" style={{ fontSize: 17, letterSpacing: 0.3 }}>{t('welcome.start')}</T>
                <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
                </View>
              </LinearGradient>
            </PressableScale>
          </Reveal>
          <SafeAreaView edges={['bottom']} />
        </View>
      </ScrollView>
    </View>
  );
}
