import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { addDays, cheapestFitting, nightsBetween, roomAmenityKey, roomTooSmall, searchInitial, stickyAction, todayAddis, type Amenity, type RoomOption, type RoomType } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { Animated, Badge, Button, Chip, EmptyState, PhotoStrip, Reveal, T, colors, radius, spacing, useBounce } from '@bookdan/ui';
import { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { Photo } from '../../src/Photo';
import { SectionTabs } from '../../src/SectionTabs';
import { PhotoCarousel, PhotoGallery } from '../../src/PhotoCarousel';
import { RatingSummary } from '../../src/RatingSummary';
import { RoomOptionPicker, optionKey } from '../../src/RoomOptions';
import { callPhone, openDirections } from '../../src/links';
import { RatingBadge, distanceText } from '../../src/rating';
import { FOOTER_CLEARANCE, StickyFooter } from '../../src/StickyFooter';
import { DatesSheet, GuestsSheet, type Party } from '../../src/StayPickers';
import { price, shortDate } from '../../src/format';
import { useProperty } from '../../src/queries';
import { usePrefs } from '../../src/store';
import { useDisplay } from '../../src/display';

const AMENITY_ICON: Record<Amenity, keyof typeof Ionicons.glyphMap> = {
  generator: 'flash-outline',
  hot_water: 'water-outline',
  wifi: 'wifi-outline',
  parking: 'car-outline',
  pay_at_hotel: 'cash-outline',
  ac: 'snow-outline',
  pool: 'sunny-outline',
  restaurant: 'restaurant-outline',
  gym: 'fitness-outline',
  spa: 'flower-outline',
  airport_shuttle: 'airplane-outline',
  laundry: 'shirt-outline',
  front_desk_24h: 'time-outline',
  water_tank: 'water',
};
const LOW_STOCK = 3; // "Only 3 left" appears at this many rooms or fewer
const AMENITIES_SHOWN = 8; // two rows on a phone; "View all" shows the rest

type Section = 'overview' | 'amenities' | 'reviews' | 'rules';

/** A small tag on a room: what comes with it, such as breakfast or free cancellation. */
function RoomTag({ label, tone }: { label: string; tone?: 'good' | 'warn' }) {
  const good = tone === 'good';
  const warn = tone === 'warn';
  return (
    <View style={{ paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill, borderWidth: 1, borderColor: good ? colors.success : warn ? colors.warning : colors.line, backgroundColor: good ? colors.successSoft : warn ? colors.warningSoft : colors.surface }}>
      <T variant="label" color={good ? colors.success : warn ? colors.warning : colors.inkSoft}>{label}</T>
    </View>
  );
}

/** A room feature as the hotel typed it, in the guest's language when it is a known one. */
function roomAmenityLabel(t: (k: string) => string, raw: string): string {
  const key = roomAmenityKey(raw);
  return key ? t(`room_amenity.${key}`) : raw.trim();
}

function RoomCard({ room, nights, rooms, guests, busy, onSelect }: { room: RoomType; nights: number; rooms: number; guests: number; busy: boolean; onSelect: (o: RoomOption) => void }) {
  const { t } = useTranslation();
  // Free, but even the rooms asked for together sleep fewer than the party: say how many it takes, and do not let it be chosen.
  const tooSmall = room.rooms_left >= rooms && roomTooSmall(room, rooms, guests);
  // The hotel's extras (breakfast, non-refundable) show as choices; a room with none shows just its price.
  const options: RoomOption[] = room.options?.length ? room.options : [{ meal: 'room_only', refundable: true, price_santim: room.price_santim }];
  // Guard against an older cached room that predates these fields, so the page never crashes.
  const photos = room.photos ?? [];
  const amenities = room.amenities ?? [];
  const [chosen, setChosen] = useState(optionKey(options[0]));
  const [gallery, setGallery] = useState(false);
  const option = options.find((o) => optionKey(o) === chosen) ?? options[0];
  // The exact price of the stay: the server prices every night on its own (weekend, season and special-date prices); older answers have
  // only the nightly price.
  const total = option.stay_santim ?? option.price_santim * nights;
  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: colors.line, marginTop: spacing.md }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {room.photo_thumb ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('property.photos', { count: photos.length })} onPress={() => setGallery(true)} style={{ marginRight: spacing.md }}>
            <Photo uri={room.photo_thumb} name={room.name} style={{ width: 96, height: 96, borderRadius: radius.md }} />
            <View style={{ position: 'absolute', right: 4, bottom: 4, backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
              <T variant="label" color="#fff">{photos.length}</T>
            </View>
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }}>
          <T variant="h3">{room.name}</T>
          <T variant="small" color={colors.inkSoft}>{t('property.sleeps', { count: room.capacity })}</T>
          {tooSmall ? (
            <T variant="small" color={colors.danger} style={{ marginTop: 2 }}>
              {t('property.fits_up_to', { guests: t('common.guest', { count: room.capacity * rooms }), rooms: t('common.room', { count: rooms }) })}
            </T>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs }}>
            {option.meal === 'breakfast' ? <RoomTag label={t('property.tag_breakfast_incl')} tone="good" /> : null}
            {option.refundable ? <RoomTag label={t('property.tag_free_cancel')} tone="good" /> : <RoomTag label={t('property.tag_nonref')} tone="warn" />}
            {amenities.filter((a) => a.trim()).slice(0, 2).map((a) => <RoomTag key={a} label={roomAmenityLabel(t, a)} />)}
          </View>
          {room.rooms_left > 0 && room.rooms_left <= LOW_STOCK
            ? <T variant="label" color={colors.danger} style={{ marginTop: spacing.xs }}>⚑ {t('property.rooms_left', { count: room.rooms_left })}</T>
            : null}
        </View>
        {options.length === 1 ? (
          <View style={{ alignItems: 'flex-end', marginLeft: spacing.sm }}>
            <T variant="h3" color={colors.primaryInk}>{price(option.price_santim, room.currency)}</T>
            <T variant="label" color={colors.muted} style={{ textAlign: 'right', maxWidth: 140 }}>{t(room.stay_rates_vary ? 'property.rates_vary_avg' : 'common.per_night')}</T>
            <T variant="label" color={colors.muted}>{t('common.taxes_extra')}</T>
          </View>
        ) : null}
      </View>
      {options.length > 1 ? (
        <>
          <RoomOptionPicker options={options} value={chosen} currency={room.currency} ratesVary={room.stay_rates_vary} onChange={(o) => setChosen(optionKey(o))} />
          <T variant="label" color={colors.muted} style={{ marginTop: spacing.xs }}>{t('common.taxes_extra')}</T>
        </>
      ) : null}
      {nights > 1 ? (
        <T variant="small" color={colors.inkSoft} style={{ marginTop: spacing.sm }}>
          {price(total, room.currency)} {t('property.total_for', { nights: t('common.night', { count: nights }) })}
        </T>
      ) : null}
      {photos.length ? <PhotoGallery photos={photos} visible={gallery} name={room.name} onClose={() => setGallery(false)} /> : null}
      <Button
        title={room.rooms_left >= rooms ? t('property.select_room') : room.rooms_left > 0 ? t('property.only_left', { count: room.rooms_left }) : t('results.sold_out')}
        disabled={room.rooms_left < rooms || tooSmall || busy}
        onPress={() => onSelect(option)}
        style={{ marginTop: spacing.md }}
      />
    </View>
  );
}

export default function PropertyScreen() {
  useDisplay((st) => st.version); // redraw when the display currency changes
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const raw = useLocalSearchParams<{ id: string; in?: string; out?: string; guests?: string; adults?: string; children?: string; rooms?: string }>();
  // A link without dates (shared, typed or reopened in a browser) shows tonight rather than a blank screen.
  const [today] = useState(() => todayAddis());
  const isDay = (s?: string) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '');
  const datesOk = isDay(raw.in) && isDay(raw.out) && raw.in! >= today && raw.out! > raw.in!;
  const p = { ...raw, in: datesOk ? raw.in! : today, out: datesOk ? raw.out! : addDays(today, 1) };
  const query = useProperty(p.id, p.in, p.out);
  // New dates are being priced: the old answer stays on screen, but nothing can be chosen until the new prices are in.
  const updating = query.isPlaceholderData;
  const guests = Number(p.guests) || 1;
  const roomCount = Number(p.rooms) || 1;
  const [showVerified, setShowVerified] = useState(false);
  const [allAmenities, setAllAmenities] = useState(false);
  // The stay can be changed here: the dates box opens the calendar, the guests box the rooms/adults/children counters. On Done the page's
  // params change, so prices and rooms left are fetched for the new stay.
  const [editDates, setEditDates] = useState(false);
  const [editGuests, setEditGuests] = useState(false);
  const partyNow = (): Party => {
    const s = searchInitial({ ...raw, guests: String(guests), rooms: String(roomCount) }, today);
    return { rooms: s.rooms, adults: s.adults, children: s.children };
  };
  const [party, setParty] = useState<Party>(partyNow);
  const openGuests = () => { setParty(partyNow()); setEditGuests(true); };
  const closeGuests = () => {
    setEditGuests(false);
    const now = partyNow();
    if (party.rooms !== now.rooms || party.adults !== now.adults || party.children !== now.children) {
      router.setParams({ guests: String(party.adults + party.children), adults: String(party.adults), children: String(party.children), rooms: String(party.rooms) });
    }
  };
  const [cardYs, setCardYs] = useState<Record<string, number>>({}); // each room card's place in the rooms section, to scroll to it
  const scroller = useRef<ScrollView>(null);
  const [ys, setYs] = useState<Record<Section | 'rooms', number>>({ overview: 0, amenities: 0, reviews: 0, rules: 0, rooms: 0 });
  const [tab, setTab] = useState<Section>('overview');
  const saved = usePrefs((s) => s.saved.includes(p.id));
  const toggleSaved = usePrefs((s) => s.toggleSaved);
  const addRecentlyViewed = usePrefs((s) => s.addViewed);
  const nights = nightsBetween(p.in, p.out);
  const column = Math.min(width, 640);
  const heroHeight = Math.min(Math.round(column * 0.95), 460);
  const heart = useBounce();
  const months = t('months.short', { returnObjects: true }) as unknown as string[];
  // The photo moves at half speed while scrolling and stretches when pulled down.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => { scrollY.value = e.contentOffset.y; });
  const heroStyle = useAnimatedStyle(() => {
    const y = scrollY.value;
    return {
      transform: [
        { translateY: y * 0.5 },
        { scale: y < 0 ? 1 + Math.min(-y, 200) / heroHeight : 1 },
      ],
    };
  });

  // The top bar (back, name, share, save) fades in once the photo has scrolled away.
  const barStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [heroHeight * 0.55, heroHeight * 0.8], [0, 1], Extrapolation.CLAMP),
  }));

  useEffect(() => { if (p.id) addRecentlyViewed(p.id); }, [p.id, addRecentlyViewed]);

  const circle = { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center', zIndex: 2 } as const;
  const back = (
    <Pressable accessibilityLabel={t('common.back')} onPress={() => router.back()} style={[circle, { position: 'absolute', top: insets.top + 8, left: spacing.lg }]}>
      <Ionicons name="chevron-back" size={22} color={colors.ink} />
    </Pressable>
  );

  if (query.isPending) {
    return <View style={{ flex: 1, justifyContent: 'center' }}>{back}<ActivityIndicator color={colors.primary} size="large" /></View>;
  }
  if (query.isError) {
    return (
      <SafeAreaView style={{ flex: 1 }}>
        {back}
        <EmptyState icon="⚠️" title={t('results.error_title')} body={t('results.error_body')} actionLabel={t('common.retry')} onAction={() => query.refetch()} />
      </SafeAreaView>
    );
  }

  const { property: prop, room_types, reviews, rating_summary, nearby } = query.data;
  // The footer shows the cheapest room the party fits in: enough rooms free, and enough beds across them.
  const cheapestRoom = cheapestFitting(room_types, roomCount, guests);
  const action = stickyAction(room_types, roomCount, guests);
  const anyFree = room_types.some((r) => r.rooms_left > 0);
  const sheetTop = heroHeight - 28; // the white sheet overlaps the photo by 28
  const goTo = (s: Section) => { setTab(s); scroller.current?.scrollTo({ y: Math.max(sheetTop + ys[s] - 8, 0), animated: true }); };
  const mark = (s: Section | 'rooms') => ({ onLayout: (e: { nativeEvent: { layout: { y: number } } }) => { const y = e.nativeEvent.layout.y; setYs((c) => (c[s] === y ? c : { ...c, [s]: y })); } });
  const placeName = (pl: { name: string; name_am?: string }) => (i18n.language === 'am' && pl.name_am ? pl.name_am : pl.name);
  const locationScore = rating_summary.categories.location;
  const closest = nearby[0];

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Animated.ScrollView ref={scroller as any} onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: FOOTER_CLEARANCE }} showsVerticalScrollIndicator={false}>
        <View style={{ overflow: 'hidden' }}>
          <Animated.View style={heroStyle}>
            <PhotoCarousel photos={prop.photos.length ? prop.photos : prop.photo_url ? [prop.photo_url] : []} accent={prop.accent} name={prop.name} width={column} height={heroHeight} />
          </Animated.View>
          {back}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('property.share')}
            onPress={() => Share.share({ message: t('property.share_message', { name: prop.name, area: `${prop.area}, ${prop.city}`, rating: prop.rating ? `★ ${prop.rating.toFixed(1)} · ${prop.review_count} ${t('property.tab_reviews').toLowerCase()}\n` : '' }) }).catch(() => undefined)}
            style={[circle, { position: 'absolute', top: insets.top + 8, right: spacing.lg + 52 }]}
          >
            <Ionicons name="share-social-outline" size={22} color={colors.ink} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('wishlist.save')}
            accessibilityState={{ selected: saved }}
            onPress={() => { if (!saved) heart.bounce(); toggleSaved(prop.id); }}
            style={[circle, { position: 'absolute', top: insets.top + 8, right: spacing.lg }]}
          >
            <Animated.View style={heart.style}><Ionicons name={saved ? 'heart' : 'heart-outline'} size={22} color={saved ? colors.favorite : colors.ink} /></Animated.View>
          </Pressable>
        </View>

        {/* White sheet overlapping the photo */}
        <View style={{ marginTop: -28, backgroundColor: colors.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>
          <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: spacing.md }} />

          <View {...mark('overview')}>
            <T variant="display" style={{ fontSize: 28, lineHeight: 36 }}>{prop.name}</T>
            <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', marginTop: spacing.xs }}>
              {prop.badge === 'verified' ? (
                <Pressable onPress={() => setShowVerified(!showVerified)} accessibilityRole="button">
                  <Badge icon="✓" label={t('property.verified')} />
                </Pressable>
              ) : null}
              <T variant="label" color={colors.muted}>{t(`type.${prop.type}`).toUpperCase()}</T>
            </View>
            {showVerified ? <T variant="small" color={colors.inkSoft} style={{ marginTop: spacing.sm }}>{t('property.verified_info')}</T> : null}
            <Pressable onPress={() => goTo('reviews')} accessibilityRole="button" style={{ marginTop: spacing.md }}>
              <RatingBadge rating={prop.rating} count={prop.review_count} />
            </Pressable>
            <View style={{ height: 2, borderRadius: 1, backgroundColor: colors.primary, marginTop: spacing.md }} />
            {prop.reply_minutes != null ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: spacing.xs }}>
                <Ionicons name="flash-outline" size={16} color={colors.success} />
                <T variant="small" color={colors.success}>{t('results.replies_in', { min: prop.reply_minutes })}</T>
              </View>
            ) : null}

            {/* Where it is, with a map link and the closest landmark */}
            <Pressable
              accessibilityRole="button"
              onPress={async () => { if (!(await openDirections({ lat: prop.lat, lng: prop.lng, label: prop.name }))) Alert.alert(t('common.cannot_open_title'), t('common.cannot_open_body', { value: prop.address })); }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md, minHeight: 48 }}
            >
              <View style={{ width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="location" size={20} color={colors.primaryInk} />
              </View>
              <View style={{ flex: 1 }}>
                <T variant="small" numberOfLines={2}>{prop.area}, {prop.city}</T>
                {closest ? <T variant="small" color={colors.inkSoft}>{distanceText(t, { name: placeName(closest), distance_m: closest.distance_m })}</T> : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.primaryInk} />
            </Pressable>

            {/* Your stay, as chosen in the search: tap either box to change it here. */}
            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('property.change_dates')}
                onPress={() => setEditDates(true)}
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.primary, borderRadius: radius.md, padding: spacing.md }}
              >
                <Ionicons name="calendar-outline" size={18} color={colors.primaryInk} />
                <T variant="small" color={colors.primaryInk} style={{ flexShrink: 1 }}>{shortDate(p.in, months)} – {shortDate(p.out, months)}</T>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('property.change_guests')}
                onPress={openGuests}
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.primary, borderRadius: radius.md, padding: spacing.md }}
              >
                <Ionicons name="person-outline" size={18} color={colors.primaryInk} />
                <T variant="small" color={colors.primaryInk} style={{ flexShrink: 1 }}>{t('common.guest', { count: guests })} · {t('common.room', { count: roomCount })}</T>
              </Pressable>
            </View>
            {updating ? <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.sm, alignSelf: 'flex-start' }} /> : null}
            <T variant="small" color={colors.inkSoft} style={{ marginTop: spacing.sm }}>
              {t('property.check_in_from', { time: prop.check_in_time })} · {t('property.check_out_until', { time: prop.check_out_time })}
            </T>
          </View>

          {/* Jump to a part of the page */}
          <SectionTabs
            value={tab}
            onChange={goTo}
            tabs={[
              { key: 'overview', label: t('property.tab_overview'), icon: 'information-circle-outline' },
              { key: 'amenities', label: t('property.tab_amenities'), icon: 'sparkles-outline' },
              { key: 'reviews', label: t('property.tab_reviews'), icon: 'star-outline' },
              { key: 'rules', label: t('property.tab_rules'), icon: 'document-text-outline' },
            ]}
          />

          <T variant="displaySm">{t('property.about')}</T>
          <T color={colors.inkSoft} style={{ marginTop: spacing.xs }}>{i18n.language === 'am' && prop.description_am ? prop.description_am : prop.description}</T>
          {(i18n.language === 'am' && prop.directions_am ? prop.directions_am : prop.directions) ? (
            <View style={{ marginTop: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.primarySoft }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                <Ionicons name="walk-outline" size={18} color={colors.primaryInk} />
                <T variant="h3" color={colors.primaryInk}>{t('property.directions_title')}</T>
              </View>
              <T color={colors.ink} style={{ marginTop: spacing.xs }}>{i18n.language === 'am' && prop.directions_am ? prop.directions_am : prop.directions}</T>
            </View>
          ) : null}
          {prop.phone ? (
            <Button
              variant="secondary"
              icon="call-outline"
              title={t('property.call')}
              onPress={async () => {
                if (!(await callPhone(prop.phone))) Alert.alert(t('common.cannot_open_title'), t('common.cannot_open_body', { value: prop.phone }));
              }}
              style={{ marginTop: spacing.lg }}
            />
          ) : null}

          <View {...mark('rooms')}>
            <T variant="displaySm" style={{ marginTop: spacing.xl }}>{t('property.rooms')}</T>
            {room_types.map((r, i) => (
              <View key={r.id} onLayout={(e) => { const y = e.nativeEvent.layout.y; setCardYs((c) => (c[r.id] === y ? c : { ...c, [r.id]: y })); }}>
                <Reveal index={i}>
                  <RoomCard
                    room={r}
                    nights={nights}
                    rooms={roomCount}
                    guests={guests}
                    busy={updating}
                    onSelect={(o) => router.push({ pathname: '/checkout', params: { id: prop.id, room: r.id, in: p.in, out: p.out, guests: p.guests ?? '1', children: p.children ?? '0', rooms: p.rooms ?? '1', meal: o.meal, refundable: String(o.refundable) } })}
                  />
                </Reveal>
              </View>
            ))}
          </View>

          <View {...mark('amenities')}>
            <T variant="displaySm" style={{ marginTop: spacing.xl }}>{t('property.tab_amenities')}</T>
            {/* Amenity icons, each with a caption (never icon alone): the first two rows, and "View all" for the rest. */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.md }}>
              {(allAmenities ? prop.amenities : prop.amenities.slice(0, AMENITIES_SHOWN)).map((a) => (
                <View key={a} style={{ alignItems: 'center', width: 72 }}>
                  <View style={{ width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={AMENITY_ICON[a] ?? 'checkmark-circle-outline'} size={22} color={colors.primaryInk} />
                  </View>
                  <T variant="label" color={colors.inkSoft} numberOfLines={2} style={{ textAlign: 'center', marginTop: spacing.xs }}>{t(`amenity.${a}`)}</T>
                </View>
              ))}
            </View>
            {prop.amenities.length > AMENITIES_SHOWN ? (
              <Pressable accessibilityRole="button" onPress={() => setAllAmenities(!allAmenities)} hitSlop={8} style={{ alignSelf: 'flex-start', marginTop: spacing.md, minHeight: 44, justifyContent: 'center' }}>
                <T variant="h3" color={colors.primaryInk}>{allAmenities ? t('property.amenities_less') : t('property.amenities_all', { count: prop.amenities.length })}</T>
              </Pressable>
            ) : null}
          </View>

          <T variant="displaySm" style={{ marginTop: spacing.xl }}>{t('property.nearby')}</T>
          <View style={{ padding: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, marginTop: spacing.md }}>
            <T variant="small" color={colors.inkSoft}>{t('property.address')}</T>
            <T>{prop.address}</T>
            {locationScore != null ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.sm }}>
                <Ionicons name="location-outline" size={16} color={colors.inkSoft} />
                <T variant="small" color={colors.inkSoft}>{t('property.location_rated', { score: locationScore.toFixed(1) })}</T>
              </View>
            ) : null}
            {nearby.map((pl) => (
              <View key={pl.name} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line, marginTop: spacing.sm }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 }}>
                  <Ionicons name="flag-outline" size={18} color={colors.primaryInk} />
                  <T numberOfLines={1} style={{ flexShrink: 1 }}>{placeName(pl)}</T>
                </View>
                <T variant="small" color={colors.inkSoft}>{pl.distance_m < 1000 ? `${Math.max(10, Math.round(pl.distance_m / 10) * 10)} m` : `${(pl.distance_m / 1000).toFixed(1)} km`}</T>
              </View>
            ))}
            <Button
              variant="secondary"
              icon="map-outline"
              title={t('property.open_maps')}
              onPress={async () => { if (!(await openDirections({ lat: prop.lat, lng: prop.lng, label: prop.name }))) Alert.alert(t('common.cannot_open_title'), t('common.cannot_open_body', { value: prop.address })); }}
              style={{ marginTop: spacing.md }}
            />
          </View>

          <View {...mark('reviews')}>
            <T variant="displaySm" style={{ marginTop: spacing.xl }}>{t('property.reviews')}</T>
            <RatingSummary summary={rating_summary} />
            {reviews.length === 0 ? <T color={colors.muted} style={{ marginTop: spacing.sm }}>{t('results.no_reviews')}</T> : reviews.map((rv) => (
              <View key={rv.id} style={{ marginTop: spacing.lg }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <T variant="h3">{rv.author}</T>
                  <T variant="small" color={colors.star}>{'★'.repeat(Math.round(rv.rating))}</T>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <T variant="label" color={colors.muted}>{rv.date}</T>
                  {rv.verified ? <T variant="label" color={colors.success}>✓ {t('property.verified_stay')}</T> : null}
                </View>
                {rv.text ? <T color={colors.inkSoft} style={{ marginTop: spacing.xs }}>{rv.text}</T> : null}
                <PhotoStrip photos={rv.photos} openLabel={t('review.photo_open')} closeLabel={t('review.photo_close')} />
                {rv.reply ? (
                  <View style={{ marginTop: spacing.sm, marginLeft: spacing.md, paddingLeft: spacing.md, borderLeftWidth: 3, borderLeftColor: colors.line }}>
                    <T variant="label" color={colors.muted}>{t('review.hotel_reply')} · {rv.reply.date}</T>
                    <T color={colors.inkSoft} style={{ marginTop: 2 }}>{rv.reply.text}</T>
                  </View>
                ) : null}
              </View>
            ))}
          </View>

          <View {...mark('rules')}>
            <T variant="displaySm" style={{ marginTop: spacing.xl }}>{t('property.tab_rules')}</T>
            <T color={colors.inkSoft} style={{ marginTop: spacing.xs }}>• {t('property.check_in_from', { time: prop.check_in_time })}</T>
            <T color={colors.inkSoft} style={{ marginTop: spacing.xs }}>• {t('property.check_out_until', { time: prop.check_out_time })}</T>
            {prop.house_rules.map((rule) => <T key={rule} color={colors.inkSoft} style={{ marginTop: spacing.xs }}>• {rule}</T>)}
          </View>
        </View>
      </Animated.ScrollView>

      {/* Sticky top bar: back, the hotel's name, share and save. It fades in as the photo scrolls away. */}
      <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingTop: insets.top + 6, paddingBottom: spacing.sm, paddingHorizontal: spacing.md, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.hairline }, barStyle]}>
        <Pressable accessibilityLabel={t('common.back')} onPress={() => router.back()} hitSlop={8} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="chevron-back" size={24} color={colors.ink} />
        </Pressable>
        <T variant="h3" numberOfLines={1} style={{ flex: 1 }}>{prop.name}</T>
        <Pressable accessibilityRole="button" accessibilityLabel={t('property.share')} hitSlop={8} onPress={() => Share.share({ message: t('property.share_message', { name: prop.name, area: `${prop.area}, ${prop.city}`, rating: prop.rating ? `★ ${prop.rating.toFixed(1)} · ${prop.review_count} ${t('property.tab_reviews').toLowerCase()}\n` : '' }) }).catch(() => undefined)} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="share-social-outline" size={22} color={colors.ink} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('wishlist.save')} accessibilityState={{ selected: saved }} hitSlop={8} onPress={() => { if (!saved) heart.bounce(); toggleSaved(prop.id); }} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={heart.style}><Ionicons name={saved ? 'heart' : 'heart-outline'} size={22} color={saved ? colors.favorite : colors.ink} /></Animated.View>
        </Pressable>
      </Animated.View>

      <StickyFooter>
        {cheapestRoom && action.kind !== 'none' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md }}>
            <View style={{ flexShrink: 1 }}>
              <T variant="h2">{price(cheapestRoom.price_santim, cheapestRoom.currency)}</T>
              <T variant="label" color={colors.muted}>{t(cheapestRoom.stay_rates_vary ? 'property.rates_vary_avg' : 'common.per_night')} · {t('common.taxes_extra')}</T>
            </View>
            <Button
              title={t('property.choose_room')}
              style={{ minWidth: 160 }}
              disabled={updating}
              onPress={() => {
                // Nothing to choose (one room type, one way to book it): straight to checkout. Otherwise scroll to the room's card, or to
                // the rooms when several fit, so breakfast / non-refundable or the room type is chosen first.
                if (action.kind === 'checkout') {
                  router.push({ pathname: '/checkout', params: { id: prop.id, room: action.roomId, in: p.in, out: p.out, guests: p.guests ?? '1', children: p.children ?? '0', rooms: p.rooms ?? '1' } });
                } else {
                  // A card's top goes just below the sticky top bar, which covers the page once the photo has scrolled away.
                  const target = action.roomId && cardYs[action.roomId] !== undefined ? ys.rooms + cardYs[action.roomId] - (insets.top + 64) : ys.rooms - 8;
                  scroller.current?.scrollTo({ y: Math.max(sheetTop + target, 0), animated: true });
                }
              }}
            />
          </View>
        ) : (
          // Rooms are free but none sleeps the party in the rooms asked for: say so (the guests box above changes the party).
          <Button title={anyFree ? t('property.no_room_fits') : t('results.sold_out')} onPress={() => undefined} disabled />
        )}
      </StickyFooter>

      {/* Change the stay without leaving the hotel. */}
      <Modal visible={editDates} animationType="slide" onRequestClose={() => setEditDates(false)}>
        <DatesSheet
          today={today}
          start={p.in}
          end={p.out}
          onClose={() => setEditDates(false)}
          onDone={(s, e) => { setEditDates(false); if (s !== p.in || e !== p.out) router.setParams({ in: s, out: e }); }}
        />
      </Modal>
      <GuestsSheet visible={editGuests} value={party} onChange={setParty} onClose={closeGuests} />
    </View>
  );
}
