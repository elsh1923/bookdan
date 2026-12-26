import { Ionicons } from '@expo/vector-icons';
import { FlashList } from '@shopify/flash-list';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError } from '@bookdan/api-client';
import { ALL_AMENITIES, amenitiesFromParam, amharicName, nightsBetween, searchEditParams, type Amenity, type PropertyType, type SearchSort } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { Button, Chip, EmptyState, Reveal, Skeleton, T, colors, radius, shadow, spacing } from '@bookdan/ui';
import { HotelMap, type MapStatus } from '../src/HotelMap';
import { Photo } from '../src/Photo';
import { OtherDates } from '../src/OtherDates';
import { PropertyCard } from '../src/PropertyCard';
import { etbOnly, price, shortDate } from '../src/format';
import { useSearch, type SearchCriteria } from '../src/queries';
import { useDisplay } from '../src/display';

const TYPES: PropertyType[] = ['hotel', 'guesthouse', 'lodge', 'resort'];
const SORTS: SearchSort[] = ['recommended', 'price_asc', 'price_desc', 'rating'];
const SORTS_NEAR: SearchSort[] = ['distance', ...SORTS]; // with the guest's position, nearest first is on offer
const RATINGS = [0, 3, 3.5, 4, 4.5];
const CENTRE_KM = [0, 1, 3, 5];
// Price per night in santim: [from, to], 0 = no limit on that side.
const PRICE_BRACKETS: [number, number][] = [[0, 0], [0, 150_000], [150_000, 300_000], [300_000, 500_000], [500_000, 0]];
const STALE_AFTER_MS = 5 * 60_000;

interface Filters {
  types: PropertyType[];
  areas: string[];
  max_center_km: number;
  amenities: Amenity[];
  min_price: number;
  max_price: number;
  min_rating: number;
  breakfast: boolean;
  deals: boolean;
}
const NO_FILTERS: Filters = { types: [], areas: [], max_center_km: 0, amenities: [], min_price: 0, max_price: 0, min_rating: 0, breakfast: false, deals: false };

function bracketLabel(t: (k: string, o?: Record<string, unknown>) => string, [from, to]: [number, number]): string {
  if (!from && !to) return t('filters.price_any');
  if (!from) return t('filters.price_under', { amount: etbOnly(to) });
  if (!to) return t('filters.price_over', { amount: etbOnly(from) });
  return t('filters.price_between', { from: etbOnly(from), to: etbOnly(to) });
}

function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={onClose} />
      <View style={{ backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.xl, maxHeight: '85%', width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        {children}
      </View>
    </Modal>
  );
}

/** A filter pill with an icon in front of its label (sort and filters): the shared Chip, with its icon. */
function IconChip(props: { icon: keyof typeof Ionicons.glyphMap; label: string; selected: boolean; onPress: () => void }) {
  return <Chip {...props} />;
}

function SortSheet({ visible, value, near, onClose, onPick }: { visible: boolean; value: SearchSort; near: boolean; onClose: () => void; onPick: (s: SearchSort) => void }) {
  const { t } = useTranslation();
  return (
    <Sheet visible={visible} onClose={onClose}>
      <T variant="h2">{t('results.sort_title')}</T>
      {(near ? SORTS_NEAR : SORTS).map((s) => (
        <Pressable
          key={s}
          accessibilityRole="radio"
          accessibilityState={{ selected: value === s }}
          onPress={() => onPick(s)}
          style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: colors.line }}
        >
          <T color={value === s ? colors.primaryInk : colors.ink}>{t(`results.sort_${s}`)}</T>
          {value === s ? <T color={colors.primaryInk}>✓</T> : null}
        </Pressable>
      ))}
    </Sheet>
  );
}

function FilterSheet({ visible, filters, facets, onClose, onApply }: {
  visible: boolean; filters: Filters; facets?: { types: Record<string, number>; amenities: Record<string, number>; areas: Record<string, number>; center: Record<string, number> };
  onClose: () => void; onApply: (f: Filters) => void;
}) {
  const { t, i18n } = useTranslation();
  const [f, setF] = useState(filters);
  const toggle = <V,>(list: V[], v: V) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const count = (n?: number) => (n === undefined ? '' : ` (${n})`);
  // Neighbourhoods the results are in, busiest first, plus any already ticked. One neighbourhood alone is nothing to choose between.
  const areas = [...new Set([...Object.keys(facets?.areas ?? {}), ...f.areas])].sort((a, b) => (facets?.areas[b] ?? 0) - (facets?.areas[a] ?? 0) || a.localeCompare(b));
  const areaName = (a: string) => (i18n.language === 'am' && amharicName(a)) || a;
  const showCentre = f.max_center_km > 0 || Object.values(facets?.center ?? {}).some((n) => n > 0);
  return (
    <Sheet visible={visible} onClose={onClose}>
      <T variant="h2">{t('filters.title')}</T>
      <ScrollView>
        <T variant="h3" style={{ marginTop: spacing.lg }}>{t('filters.price')}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
          {PRICE_BRACKETS.map((b) => (
            <Chip key={b.join('-')} label={bracketLabel(t, b)} selected={f.min_price === b[0] && f.max_price === b[1]} onPress={() => setF({ ...f, min_price: b[0], max_price: b[1] })} />
          ))}
        </View>
        {areas.length > 1 || f.areas.length ? (
          <>
            <T variant="h3" style={{ marginTop: spacing.lg }}>{t('filters.area')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
              {areas.map((a) => <Chip key={a} label={`${areaName(a)}${count(facets?.areas[a] ?? 0)}`} selected={f.areas.includes(a)} onPress={() => setF({ ...f, areas: toggle(f.areas, a) })} />)}
            </View>
          </>
        ) : null}
        {showCentre ? (
          <>
            <T variant="h3" style={{ marginTop: spacing.lg }}>{t('filters.center')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
              {CENTRE_KM.map((km) => <Chip key={km} label={km === 0 ? t('filters.center_any') : `${t('filters.center_within', { n: km })}${count(facets?.center[km])}`} selected={f.max_center_km === km} onPress={() => setF({ ...f, max_center_km: km })} />)}
            </View>
          </>
        ) : null}
        <T variant="h3" style={{ marginTop: spacing.lg }}>{t('filters.rating')}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
          {RATINGS.map((r) => (
            <Chip key={r} label={r === 0 ? t('filters.rating_any') : `★ ${t('filters.rating_min', { n: r })}`} selected={f.min_rating === r} onPress={() => setF({ ...f, min_rating: r })} />
          ))}
        </View>
        <T variant="h3" style={{ marginTop: spacing.lg }}>{t('filters.offers')}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
          <Chip label={t('filters.breakfast')} selected={f.breakfast} onPress={() => setF({ ...f, breakfast: !f.breakfast })} />
          <Chip label={t('filters.deals')} selected={f.deals} onPress={() => setF({ ...f, deals: !f.deals })} />
        </View>
        <T variant="h3" style={{ marginTop: spacing.lg }}>{t('filters.type')}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
          {TYPES.map((x) => <Chip key={x} label={`${t(`type.${x}`)}${count(facets?.types[x] ?? (facets ? 0 : undefined))}`} selected={f.types.includes(x)} onPress={() => setF({ ...f, types: toggle(f.types, x) })} />)}
        </View>
        <T variant="h3" style={{ marginTop: spacing.lg }}>{t('filters.amenities')}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
          {/* Only features some hotel in these results has (plus any already ticked), so no filter leads to an empty list. */}
          {ALL_AMENITIES.filter((x) => !facets || (facets.amenities[x] ?? 0) > 0 || f.amenities.includes(x)).map((x) => <Chip key={x} label={`${t(`amenity.${x}`)}${count(facets?.amenities[x] ?? (facets ? 0 : undefined))}`} selected={f.amenities.includes(x)} onPress={() => setF({ ...f, amenities: toggle(f.amenities, x) })} />)}
        </View>
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xl }}>
        <Button variant="secondary" title={t('filters.reset')} style={{ flex: 1 }} onPress={() => setF(NO_FILTERS)} />
        <Button title={t('filters.apply')} style={{ flex: 2 }} onPress={() => onApply(f)} />
      </View>
    </Sheet>
  );
}

export default function Results() {
  useDisplay((st) => st.version); // redraw when the display currency changes
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const p = useLocalSearchParams<{ q?: string; in: string; out: string; guests: string; adults?: string; children?: string; rooms?: string; lat?: string; lng?: string; amenities?: string; pay_at_hotel?: string }>();
  // "Near me": the guest's position came with the search.
  const near = p.lat && p.lng && !isNaN(Number(p.lat)) && !isNaN(Number(p.lng)) ? { lat: Number(p.lat), lng: Number(p.lng) } : null;
  const months = t('months.short', { returnObjects: true }) as unknown as string[];

  // A link can open Results with amenities already picked (`?amenities=pay_at_hotel` or `?pay_at_hotel=1`, as the Home promo does); Reset clears them.
  const [filters, setFilters] = useState<Filters>(() => {
    const amenities = amenitiesFromParam(p.pay_at_hotel === '1' || p.pay_at_hotel === 'true' ? [p.amenities ?? '', 'pay_at_hotel'] : p.amenities);
    return amenities.length ? { ...NO_FILTERS, amenities } : NO_FILTERS;
  });
  const [sort, setSort] = useState<SearchSort>(near ? 'distance' : 'recommended');
  const [picked, setPicked] = useState<string | null>(null); // the hotel tapped on the map
  const [mapStatus, setMapStatus] = useState<MapStatus>('loading');
  const [showFilters, setShowFilters] = useState(false);
  const [showSort, setShowSort] = useState(false);
  const [view, setView] = useState<'list' | 'map'>('list');

  const criteria = useMemo<SearchCriteria>(
    () => ({
      q: p.q ?? '', check_in: p.in, check_out: p.out, guests: Number(p.guests) || 1, rooms: Number(p.rooms) || 1,
      types: filters.types, amenities: filters.amenities, sort,
      areas: filters.areas.length ? filters.areas : undefined, max_center_km: filters.max_center_km || undefined,
      min_price: filters.min_price || undefined, max_price: filters.max_price || undefined, min_rating: filters.min_rating || undefined,
      breakfast: filters.breakfast || undefined, deals: filters.deals || undefined,
      lat: near?.lat, lng: near?.lng,
    }),
    [p.q, p.in, p.out, p.guests, p.rooms, filters, sort, near?.lat, near?.lng],
  );
  const query = useSearch(criteria);
  const items = query.data?.pages.flatMap((pg) => pg.items) ?? [];
  // The lowest price among the hotels loaded so far: shown only when it is strictly below the next one, so it means something.
  const bestPriceId = useMemo(() => {
    const open = items.filter((i) => i.available).sort((a, b) => a.from_price_santim - b.from_price_santim);
    return open.length >= 2 && open[0].from_price_santim < open[1].from_price_santim ? open[0].id : null;
  }, [items]);
  const total = query.data?.pages[0]?.total ?? items.length;
  // Hotels that are full for these dates but can offer nearby dates (the first page carries the list).
  const otherDates = query.data?.pages[0]?.other_dates ?? [];
  const facets = query.data?.pages[0]?.facets;
  // The map shows every hotel, not just the first page.
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  useEffect(() => {
    if (view === 'map' && hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [view, hasNextPage, isFetchingNextPage, fetchNextPage]);
  const pickedItem = items.find((i) => i.id === picked) ?? null;
  const nights = nightsBetween(p.in, p.out);
  const stale = query.data && Date.now() - query.dataUpdatedAt > STALE_AFTER_MS;
  const filterCount =
    filters.types.length + filters.areas.length + (filters.max_center_km ? 1 : 0) + filters.amenities.length + (filters.min_price || filters.max_price ? 1 : 0) + (filters.min_rating ? 1 : 0) + (filters.breakfast ? 1 : 0) + (filters.deals ? 1 : 0);
  const quickRating = filters.min_rating === 4;
  const hasAmenity = (a: Amenity) => filters.amenities.includes(a);
  const toggleAmenity = (a: Amenity) =>
    setFilters({ ...filters, amenities: hasAmenity(a) ? filters.amenities.filter((x) => x !== a) : [...filters.amenities, a] });

  const errorView = () => {
    const offline = query.error instanceof ApiError && query.error.code === 'NETWORK';
    return (
      <EmptyState
        icon={offline ? '📡' : '⚠️'}
        title={t(offline ? 'results.offline_title' : 'results.error_title')}
        body={t(offline ? 'results.offline_body' : 'results.error_body')}
        actionLabel={t('common.retry')}
        onAction={() => query.refetch()}
      />
    );
  };

  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <View style={{ paddingTop: spacing.md, paddingBottom: spacing.sm }}>
        {/* The search as one bar: tap it to change the place, dates or guests. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('search.heading')}
          onPress={() => router.push({ pathname: '/search', params: searchEditParams(p) })}
          style={[{ marginHorizontal: spacing.lg, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line }, shadow.card]}
        >
          <Pressable accessibilityLabel={t('common.back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={8} style={{ width: 36, height: 36, justifyContent: 'center' }}>
            <Ionicons name="arrow-back" size={22} color={colors.ink} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <T variant="h3" numberOfLines={1}>{p.q || (near ? t('results.near_me') : t('results.title'))}</T>
            <T variant="label" color={colors.muted} numberOfLines={1}>
              {shortDate(p.in, months)} – {shortDate(p.out, months)} · {t('common.night', { count: nights })} · {t('common.guest', { count: Number(p.guests) || 1 })}{Number(p.rooms) > 1 ? ` · ${t('common.room', { count: Number(p.rooms) })}` : ''}
            </T>
          </View>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="search" size={18} color={colors.primaryInk} />
          </View>
        </Pressable>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>
          <IconChip icon="swap-vertical-outline" label={`${t('results.sort')}: ${t(`results.sort_${sort}`)}`} selected={sort !== 'recommended'} onPress={() => setShowSort(true)} />
          <IconChip icon="options-outline" label={`${t('results.filters')}${filterCount ? ` (${filterCount})` : ''}`} selected={filterCount > 0} onPress={() => setShowFilters(true)} />
          <Chip label={t('results.quick_rating')} selected={quickRating} onPress={() => setFilters({ ...filters, min_rating: quickRating ? 0 : 4 })} />
          {/* One-tap filters that are always there: on, then off again with a second tap. */}
          <Chip label={t('amenity.pay_at_hotel')} selected={hasAmenity('pay_at_hotel')} onPress={() => toggleAmenity('pay_at_hotel')} />
          <Chip label={t('filters.breakfast')} selected={filters.breakfast} onPress={() => setFilters({ ...filters, breakfast: !filters.breakfast })} />
          <Chip label={t('results.quick_deals')} selected={filters.deals} onPress={() => setFilters({ ...filters, deals: !filters.deals })} />
          <Chip label={t('amenity.wifi')} selected={hasAmenity('wifi')} onPress={() => toggleAmenity('wifi')} />
          <Chip label={t('results.list')} selected={view === 'list'} onPress={() => setView('list')} />
          <Chip label={t('results.map')} selected={view === 'map'} onPress={() => setView('map')} />
        </ScrollView>
        {stale ? <T variant="label" color={colors.warning} style={{ marginTop: spacing.sm, paddingHorizontal: spacing.lg }}>⏱ {t('common.stale')}</T> : null}
      </View>

      {view === 'map' ? (
        query.isPending ? (
          <View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator size="large" color={colors.primary} /></View>
        ) : query.isError && items.length === 0 ? (
          // The search itself failed (offline, server down): the same error as the list, not an empty map that invites a tap.
          errorView()
        ) : (
          <View style={{ flex: 1 }}>
            <HotelMap items={items} me={near} onPick={setPicked} selectedId={picked} onStatus={setMapStatus} />
            {mapStatus !== 'ready' ? null : pickedItem ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/property/[id]', params: { id: pickedItem.id, in: p.in, out: p.out, guests: p.guests, children: p.children ?? '0', rooms: p.rooms ?? '1' } })}
                style={{ position: 'absolute', left: spacing.lg, right: spacing.lg, bottom: spacing.lg, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line }}
              >
                <Photo uri={pickedItem.photo_url} accent={pickedItem.accent} name={pickedItem.name} showInitial={false} style={{ width: 64, height: 64, borderRadius: radius.md }} />
                <View style={{ flex: 1 }}>
                  <T variant="h3" numberOfLines={1}>{pickedItem.name}</T>
                  <T variant="small" color={colors.inkSoft}>{pickedItem.rating ? `★ ${pickedItem.rating.toFixed(1)} · ` : ''}{price(pickedItem.from_price_santim, pickedItem.currency)} {t('common.per_night')}</T>
                </View>
                <T variant="h3" color={colors.primaryInk}>{t('results.map_view')}</T>
              </Pressable>
            ) : (
              <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: spacing.lg, alignItems: 'center' }}>
                <T variant="small" color={colors.ink} style={{ backgroundColor: 'rgba(255,255,255,0.92)', paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.pill }}>{t('results.map_hint')}</T>
              </View>
            )}
          </View>
        )
      ) : query.isPending ? (
        <View style={{ padding: spacing.lg, gap: spacing.lg }}>
          {[0, 1, 2].map((i) => (
            <View key={i}>
              <Skeleton height={190} radius={radius.lg} />
              <Skeleton height={20} width="70%" style={{ marginTop: spacing.md }} />
              <Skeleton height={14} width="45%" style={{ marginTop: spacing.sm }} />
            </View>
          ))}
        </View>
      ) : query.isError ? (
        errorView()
      ) : items.length === 0 ? (
        <EmptyState icon="🔎" title={t('results.empty_title')} body={t('results.empty_body')} actionLabel={filterCount ? t('filters.reset') : undefined} onAction={filterCount ? () => setFilters(NO_FILTERS) : undefined} />
      ) : (
        <FlashList
          data={items}
          keyExtractor={(i) => i.id}
          contentContainerStyle={{ padding: spacing.lg }}
          renderItem={({ item, index }) => (
            <Reveal index={index}><PropertyCard item={item} bestPrice={item.id === bestPriceId} onPress={() => router.push({ pathname: '/property/[id]', params: { id: item.id, in: p.in, out: p.out, guests: p.guests, children: p.children ?? '0', rooms: p.rooms ?? '1' } })} /></Reveal>
          )}
          onEndReached={() => query.hasNextPage && !query.isFetchingNextPage && query.fetchNextPage()}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={<T variant="h3" style={{ marginBottom: spacing.md }}>{t('results.showing', { count: total })}</T>}
          ListFooterComponent={(
            <View>
              {query.isFetchingNextPage ? <ActivityIndicator color={colors.primary} /> : null}
              <OtherDates
                hotels={otherDates}
                months={months}
                onPick={(h, w) => router.push({ pathname: '/property/[id]', params: { id: h.id, in: w.check_in, out: w.check_out, guests: p.guests, children: p.children ?? '0', rooms: p.rooms ?? '1' } })}
              />
            </View>
          )}
          onRefresh={() => query.refetch()}
          refreshing={query.isRefetching && !query.isFetchingNextPage}
          extraData={i18n.language}
        />
      )}

      <SortSheet visible={showSort} value={sort} near={!!near} onClose={() => setShowSort(false)} onPick={(s) => { setSort(s); setShowSort(false); }} />
      <FilterSheet
        key={`${JSON.stringify(filters)}-${showFilters}`}
        visible={showFilters}
        filters={filters}
        facets={facets}
        onClose={() => setShowFilters(false)}
        onApply={(f) => { setFilters(f); setShowFilters(false); }}
      />
    </SafeAreaView>
  );
}
