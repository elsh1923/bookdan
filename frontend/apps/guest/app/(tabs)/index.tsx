import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PropertyType, SearchItem } from '@bookdan/domain';
import { addDays, rankForHome, todayAddis } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { Chip, EmptyState, PressableScale, Reveal, Skeleton, T, colors, gradients, radius, shadow, spacing, fonts } from '@bookdan/ui';
import { DestinationStamps } from '../../src/DestinationStamps';
import { CurrencyChip } from '../../src/CurrencyChip';
import { StayCard } from '../../src/StayCard';
import { useAllProperties, useServerCheck } from '../../src/queries';
import { usePrefs } from '../../src/store';
import { useDisplay } from '../../src/display';

type Category = PropertyType | 'all';
const CATEGORIES: Category[] = ['all', 'hotel', 'guesthouse', 'lodge', 'resort'];
const MAX_COLUMN = 640; // matches the centred column set in the root layout
const FEATURED_COUNT = 5;
const GRID_COUNT = 6;

// Home prices are for two guests, like the search card shows, so Home and Results never disagree on rooms that sleep only one.
const DEFAULT_HOME_GUESTS = 2;

const CATEGORY_ICON: Record<Category, keyof typeof Ionicons.glyphMap> = {
  all: 'apps-outline',
  hotel: 'business-outline',
  guesthouse: 'home-outline',
  lodge: 'bonfire-outline',
  resort: 'sunny-outline',
};

function Pill(props: { label: string; icon: keyof typeof Ionicons.glyphMap; selected: boolean; onPress: () => void }) {
  return <Chip {...props} />;
}

/** A quick-action tile: an icon in a soft circle, a short label. */
function QuickTile({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={label} scaleTo={0.97} style={[{ flex: 1, alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line }, shadow.card]}>
      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={22} color={colors.primaryInk} />
      </View>
      <T variant="small" color={colors.ink} style={{ textAlign: 'center' }}>{label}</T>
    </PressableScale>
  );
}

/** A promo card with a soft gradient, a title, one line of text and a call to action. */
function OfferCard({ icon, title, body, cta, gradient, ink, width, onPress }: {
  ink: string;
  icon: keyof typeof Ionicons.glyphMap; title: string; body: string; cta: string; gradient: readonly [string, string, ...string[]]; width: number; onPress: () => void;
}) {
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" scaleTo={0.98} style={{ width, borderRadius: radius.lg, overflow: 'hidden' }}>
      <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: spacing.lg, minHeight: 150, justifyContent: 'space-between' }}>
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon} size={20} color={ink} />
        </View>
        <View style={{ marginTop: spacing.md }}>
          <T variant="h3" color={ink}>{title}</T>
          <T variant="small" color={ink} style={{ marginTop: 2 }}>{body}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: spacing.sm }}>
            <T variant="small" color={ink} style={{ fontWeight: '700' }}>{cta}</T>
            <Ionicons name="arrow-forward" size={14} color={ink} />
          </View>
        </View>
      </LinearGradient>
    </PressableScale>
  );
}

/** A small reason-to-book card: an icon, a title and one line. */
function WhyCard({ icon, title, body, width }: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string; width: number }) {
  return (
    <View style={[{ width, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, gap: spacing.xs }, shadow.card]}>
      <Ionicons name={icon} size={22} color={colors.primaryInk} />
      <T variant="h3">{title}</T>
      <T variant="small" color={colors.inkSoft}>{body}</T>
    </View>
  );
}

function SectionHeader({ title, actionLabel, onAction }: { title: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, marginBottom: spacing.md }}>
      <T variant="displaySm" color={colors.ink}>{title}</T>
      {actionLabel && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={12}>
          <T variant="small" color={colors.primaryInk} style={{ fontWeight: '700' }}>{actionLabel}</T>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function Home() {
  useDisplay((st) => st.version); // redraw when the display currency changes
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // Dark status-bar icons over the light page.
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const { width } = useWindowDimensions();
  const column = Math.min(width, MAX_COLUMN);
  const wideWidth = Math.round(column * 0.82); // the next card peeks in
  const gridWidth = Math.floor((column - spacing.lg * 2 - spacing.md) / 2);
  const offerWidth = Math.round(column * 0.72);

  // Home runs on tonight plus one night and two guests until the guest picks dates in the search sheet.
  const [today] = useState(() => todayAddis());
  const checkOut = addDays(today, 1);
  const [category, setCategory] = useState<Category>('all');
  // Best hotels first; hotels that rank the same are shuffled per visit and when the guest pulls to refresh.
  const [shuffleSeed, setShuffleSeed] = useState(() => Math.random());
  const all = useAllProperties({ check_in: today, check_out: checkOut, guests: DEFAULT_HOME_GUESTS, types: category === 'all' ? [] : [category] });

  // The lists can come from the copy saved on the phone, so Home checks the server each time it is shown and says when it cannot reach it.
  const server = useServerCheck();
  const { refetch: checkServer } = server;
  useEffect(() => { if (focused) void checkServer(); }, [focused, checkServer]);
  const showingSaved = all.items.length > 0 && (all.isError || server.isError);

  const { featured, more } = useMemo(() => {
    const ranked = rankForHome(all.items, shuffleSeed);
    return { featured: ranked.slice(0, FEATURED_COUNT), more: ranked.slice(FEATURED_COUNT, FEATURED_COUNT + GRID_COUNT) };
  }, [all.items, shuffleSeed]);

  // Hotels the guest looked at before, newest first, for a quick way back.
  const viewedIds = usePrefs((s) => s.viewed);
  const recent = useMemo(() => viewedIds.map((id) => all.items.find((i) => i.id === id)).filter((x): x is SearchItem => !!x).slice(0, 6), [viewedIds, all.items]);

  const open = (item: SearchItem) =>
    router.push({ pathname: '/property/[id]', params: { id: item.id, in: today, out: checkOut, guests: String(DEFAULT_HOME_GUESTS) } });

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      {focused ? <StatusBar style="dark" /> : null}
      <ScrollView
        contentContainerStyle={{ paddingBottom: spacing.xxl }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={all.isRefetching}
            colors={[colors.primary]}
            tintColor={colors.primary}
            onRefresh={() => {
              void all.refetch().then(() => setShuffleSeed(Math.random()));
            }}
          />
        }
      >
        {/* Top of the page: the logo, a greeting, the search bar and the three places as stamps. */}
        <View style={{ paddingTop: insets.top + spacing.md, paddingHorizontal: spacing.lg, gap: spacing.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Image source={require('../../assets/icon.png')} accessibilityLabel="BOOKADDIS" style={{ width: 36, height: 36, borderRadius: 11 }} />
              <T variant="h3" style={{ letterSpacing: 2, fontFamily: fonts.bold }}>BOOKADDIS</T>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <CurrencyChip />
              <Pressable
                onPress={() => router.navigate('/profile')}
                accessibilityRole="button"
                accessibilityLabel={t('tabs.profile')}
                style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}
              >
                <Ionicons name="person-outline" size={20} color={colors.ink} />
              </Pressable>
            </View>
          </View>

          <Reveal>
            <T color={colors.muted}>ሰላም</T>
            <T variant="display" style={{ fontSize: 42, lineHeight: 48 }}>{t('home.where_to')}</T>
          </Reveal>

          <PressableScale
            onPress={() => router.push('/search')}
            accessibilityRole="search"
            accessibilityLabel={t('search.submit')}
            scaleTo={0.98}
            style={[{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingLeft: spacing.lg, paddingRight: spacing.sm, borderRadius: radius.pill, backgroundColor: colors.ink }, shadow.card]}
          >
            <T color="#FFFFFF" numberOfLines={1} style={{ flex: 1 }}>{t('search.placeholder')}</T>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="search" size={20} color={colors.onPrimary} />
            </View>
          </PressableScale>

          <Reveal index={1}>
            <DestinationStamps onPick={(q) => router.push({ pathname: '/results', params: { q, in: today, out: checkOut, guests: String(DEFAULT_HOME_GUESTS) } })} />
          </Reveal>
        </View>

        {/* Quick actions: two things guests often come here for. */}
        <View style={{ flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.lg, marginTop: spacing.xl }}>
          <QuickTile icon="navigate-outline" label={t('search.use_gps')} onPress={() => router.push({ pathname: '/search', params: { gps: '1' } })} />
          <QuickTile icon="receipt-outline" label={t('bookings.title')} onPress={() => router.navigate('/bookings')} />
        </View>

        {/* Category pills with icons. */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.xs, gap: spacing.sm }}>
          {CATEGORIES.map((c) => (
            <Pill key={c} icon={CATEGORY_ICON[c]} label={c === 'all' ? t('common.all') : t(`type.${c}`)} selected={category === c} onPress={() => setCategory(c)} />
          ))}
        </ScrollView>

        {/* Offers: soft gradients, one for paying at the hotel and one for members. */}
        <View style={{ marginTop: spacing.xl }}>
          <SectionHeader title={t('home.offers')} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={offerWidth + spacing.md} decelerationRate="fast" contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.md }}>
            <OfferCard icon="pricetag-outline" title={t('home.deal_title')} body={t('home.deal_body')} cta={t('home.see_all')} gradient={gradients.deal} ink={colors.onPrimary} width={offerWidth} onPress={() => router.push({ pathname: '/results', params: { in: today, out: checkOut, guests: String(DEFAULT_HOME_GUESTS), amenities: 'pay_at_hotel' } })} />
            <OfferCard icon="ribbon-outline" title={t('home.member_title')} body={t('home.member_body')} cta={t('home.see_all')} gradient={gradients.header} ink="#FFFFFF" width={offerWidth} onPress={() => router.navigate('/profile')} />
          </ScrollView>
        </View>

        {showingSaved ? (
          <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginHorizontal: spacing.lg, marginTop: spacing.xl, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.warningSoft }}>
            <Ionicons name="cloud-offline-outline" size={22} color={colors.warning} />
            <View style={{ flex: 1 }}>
              <T variant="h3">{t('common.stale')}</T>
              <T variant="small" color={colors.inkSoft}>{t('results.offline_body')}</T>
            </View>
            <Pressable accessibilityRole="button" onPress={() => { void checkServer(); all.refetch(); }} hitSlop={12}>
              <T variant="small" color={colors.primaryInk} style={{ fontWeight: '700' }}>{t('common.retry')}</T>
            </Pressable>
          </View>
        ) : null}

        {all.isPending ? (
          <View style={{ marginTop: spacing.xl, gap: spacing.xl }}>
            <View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.lg, marginBottom: spacing.md }}>
                <Skeleton width={190} height={24} radius={radius.sm} />
                <Skeleton width={56} height={18} radius={radius.sm} />
              </View>
              <View style={{ flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.lg }}>
                <Skeleton width={wideWidth} height={Math.round(wideWidth * 0.5625)} radius={radius.lg} />
                <Skeleton width={wideWidth} height={Math.round(wideWidth * 0.5625)} radius={radius.lg} />
              </View>
            </View>
            <View>
              <View style={{ paddingHorizontal: spacing.lg, marginBottom: spacing.md }}>
                <Skeleton width={170} height={24} radius={radius.sm} />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, paddingHorizontal: spacing.lg }}>
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} width={gridWidth} height={Math.round(gridWidth * 1.15)} radius={radius.lg} />
                ))}
              </View>
            </View>
          </View>
        ) : all.isError && all.items.length === 0 ? (
          <EmptyState icon="⚠️" title={t('results.error_title')} body={t('results.error_body')} actionLabel={t('common.retry')} onAction={() => all.refetch()} />
        ) : featured.length === 0 ? (
          <EmptyState icon="🔎" title={t('results.empty_title')} body={t('results.empty_body')} />
        ) : (
          <>
            <View style={{ marginTop: spacing.xl }}>
              <SectionHeader title={t('home.featured')} actionLabel={t('home.see_all')} onAction={() => router.push('/search')} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={wideWidth + spacing.md} decelerationRate="fast" contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.md }}>
                {featured.map((item, i) => (
                  <Reveal key={item.id} index={i}><StayCard item={item} large width={wideWidth} height={Math.round(wideWidth * 0.5625)} onPress={() => open(item)} /></Reveal>
                ))}
              </ScrollView>
            </View>

            {/* Why BOOKADDIS: three short reasons to book here. */}
            <View style={{ marginTop: spacing.xl }}>
              <SectionHeader title={t('home.why_title')} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.md }}>
                <WhyCard icon="shield-checkmark-outline" title={t('home.why_secure')} body={t('home.why_secure_body')} width={Math.round(column * 0.62)} />
                <WhyCard icon="flash-outline" title={t('home.why_fast')} body={t('home.why_fast_body')} width={Math.round(column * 0.62)} />
                <WhyCard icon="card-outline" title={t('home.why_pay')} body={t('home.why_pay_body')} width={Math.round(column * 0.62)} />
              </ScrollView>
            </View>

            {recent.length > 0 ? (
              <View style={{ marginTop: spacing.xl }}>
                <SectionHeader title={t('home.recently_viewed')} />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.md }}>
                  {recent.map((item) => (
                    <StayCard key={item.id} item={item} width={gridWidth} height={Math.round(gridWidth * 1.15)} onPress={() => open(item)} />
                  ))}
                </ScrollView>
              </View>
            ) : null}

            {more.length > 0 ? (
              <View style={{ marginTop: spacing.xl }}>
                <SectionHeader title={t('home.more')} />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, paddingHorizontal: spacing.lg }}>
                  {more.map((item, i) => {
                    const isFullLast = more.length % 2 === 1 && i === more.length - 1;
                    const cardWidth = isFullLast ? column - spacing.lg * 2 : gridWidth;
                    const cardHeight = isFullLast ? Math.round(cardWidth * 0.5625) : Math.round(gridWidth * 1.15);
                    return (
                      <Reveal key={item.id} index={i}>
                        <StayCard item={item} large={isFullLast} width={cardWidth} height={cardHeight} onPress={() => open(item)} />
                      </Reveal>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}
