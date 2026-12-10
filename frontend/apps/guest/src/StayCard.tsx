import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, View } from 'react-native';
import type { SearchItem } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { Animated, PressableScale, T, colors, dark, fonts, radius, spacing, useBounce } from '@bookdan/ui';
import { Photo } from './Photo';
import { price } from './format';
import { usePrefs } from './store';
import { useDisplay } from './display';

/** Photo-first card for the dark home screen: stars, name and price sit on a gradient over the photo. */
export function StayCard({ item, width, height, large, onPress }: {
  item: SearchItem; width: number; height: number; large?: boolean; onPress: () => void;
}) {
  useDisplay((st) => st.version); // redraw when the display currency changes
  const { t } = useTranslation();
  const saved = usePrefs((s) => s.saved.includes(item.id));
  const toggleSaved = usePrefs((s) => s.toggleSaved);
  const heart = useBounce();
  const location = [item.area, item.city].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' · ');
  const verified = item.badge === 'verified';
  const payAtHotel = item.amenities.includes('pay_at_hotel');
  const pad = large ? spacing.md : spacing.sm + 2;

  return (
    <View style={{ width }}>
      <PressableScale
        onPress={onPress}
        accessibilityRole="button"
        scaleTo={0.97}
        style={{ borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: dark.line, backgroundColor: dark.surface }}
      >
        <Photo uri={item.photo_url} accent={item.accent} name={item.name} showInitial={false} style={{ width: '100%', height }} />
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(5,10,20,0)', 'rgba(5,10,20,0.92)']}
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '75%' }}
        />
        {/* Rating & verified badges: top-left on the photo, leaving room for the heart on the right. */}
        {item.rating || verified ? (
          <View style={{ position: 'absolute', top: spacing.sm, left: spacing.sm, right: 52, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {item.rating ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: 'rgba(11,25,44,0.74)' }}>
                <Ionicons name="star" size={12} color={colors.star} />
                <T variant="label" color="#FFFFFF">{item.rating.toFixed(1)}</T>
              </View>
            ) : null}
            {verified ? (
              <View
                accessibilityLabel={t('property.verified')}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: large ? spacing.sm : 6, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.92)' }}
              >
                <Ionicons name="shield-checkmark" size={12} color={colors.accent} />
                {large ? <T variant="label" color={colors.accent}>{t('property.verified')}</T> : null}
              </View>
            ) : null}
          </View>
        ) : null}
        <View style={{ position: 'absolute', left: pad, right: pad, bottom: pad }}>
          {!item.available ? (
            <View style={{ alignSelf: 'flex-start', marginBottom: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: 'rgba(184,67,47,0.95)' }}>
              <T variant="label" color="#FFFFFF">{t('results.sold_out')}</T>
            </View>
          ) : payAtHotel ? (
            <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: 'rgba(15,107,79,0.9)' }}>
              <Ionicons name="wallet-outline" size={11} color="#FFFFFF" />
              <T variant="label" color="#FFFFFF" numberOfLines={1} style={large ? undefined : { fontSize: 10.5, lineHeight: 14 }}>{t('amenity.pay_at_hotel')}</T>
            </View>
          ) : null}
          <T variant={large ? 'displaySm' : 'h3'} color={dark.text} numberOfLines={large ? 2 : 1}>{item.name}</T>
          {location ? (
            <T variant="label" color={dark.textSoft} numberOfLines={1} style={large ? undefined : { fontSize: 11, lineHeight: 15 }}>
              {location}
            </T>
          ) : null}
          <T variant="small" color={dark.textSoft} numberOfLines={2} style={large ? undefined : { fontSize: 12, lineHeight: 16 }}>
            {t('common.from')}{' '}
            <T variant="small" color={dark.text} style={large ? { fontFamily: fonts.bold } : { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16 }}>
              {price(item.from_price_santim, item.currency)}
            </T>{' '}
            {t('common.per_night')}
          </T>
        </View>
      </PressableScale>

      {/* Sibling of the card Pressable, not a child: nested buttons are invalid on the web. */}
      <Pressable
        onPress={() => { if (!saved) heart.bounce(); toggleSaved(item.id); }}
        accessibilityRole="button"
        accessibilityLabel={t('wishlist.save')}
        accessibilityState={{ selected: saved }}
        hitSlop={8}
        style={{ position: 'absolute', top: spacing.sm, right: spacing.sm, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
      >
        <Animated.View style={heart.style}><Ionicons name={saved ? 'heart' : 'heart-outline'} size={24} color={saved ? colors.favorite : '#fff'} /></Animated.View>
      </Pressable>
    </View>
  );
}
