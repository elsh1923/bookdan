import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ApiError } from '@bookdan/api-client';
import { REVIEW_PHOTO_MAX, type Booking } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { Button, PhotoStrip, T, colors, radius, spacing } from '@bookdan/ui';
import { api } from './api';
import { Field } from './Field';

function Stars({ value, onChange }: { value: number; onChange?: (n: number) => void }) {
  const { t } = useTranslation();
  // A finished review is read as one picture ("Rated 4 out of 5"); while writing, each star says how many stars it gives.
  return (
    <View style={{ flexDirection: 'row', gap: 4 }} accessible={!onChange} accessibilityLabel={onChange ? undefined : t('review.rated', { count: value })}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable
          key={n}
          disabled={!onChange}
          accessibilityRole={onChange ? 'button' : undefined}
          accessibilityLabel={onChange ? t('review.stars', { count: n }) : undefined}
          accessibilityState={{ selected: n <= value }}
          hitSlop={6}
          onPress={() => onChange?.(n)}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name={n <= value ? 'star' : 'star-outline'} size={32} color={n <= value ? colors.star : colors.muted} />
        </Pressable>
      ))}
    </View>
  );
}

type Picked = { uri: string; base64: string };

/** The phone's own photo chooser. It gives the pictures as compressed copies, which the server resizes again. */
async function choosePhotos(room: number): Promise<Picked[]> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: room > 1, selectionLimit: room, quality: 0.7, base64: true });
  if (result.canceled) return [];
  return result.assets.slice(0, room).flatMap((a) => (a.base64 ? [{ uri: a.uri, base64: a.base64 }] : []));
}

/** Sends the pictures one by one. Whatever fails is reported; the ones that arrived stay. */
async function sendPhotos(booking: Booking, photos: Picked[]): Promise<{ booking: Booking; failed: boolean }> {
  let latest = booking;
  let failed = false;
  for (const photo of photos) {
    try {
      latest = await api.addReviewPhoto(booking.id, photo.base64);
    } catch {
      failed = true;
    }
  }
  return { booking: latest, failed };
}

const TILE = { width: 84, height: 84, borderRadius: radius.md, backgroundColor: colors.line } as const;

/**
 * After the stay: stars, an optional comment and up to three photos, once per booking. The server decides when a review is allowed
 * (booking.can_review) and keeps the guest's review (booking.review), shown with the first name only.
 */
const ASPECTS = ['cleanliness', 'location', 'staff', 'value'] as const;
type Aspect = (typeof ASPECTS)[number];

/** One small row of five tappable stars for a sub-rating. Tapping the star you already chose clears it (the sub-ratings are optional). */
function AspectRow({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
      <T variant="small" style={{ flex: 1 }}>{label}</T>
      <View style={{ flexDirection: 'row' }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${label} ${n}`} accessibilityState={{ selected: n <= value }} hitSlop={4} onPress={() => onChange(n === value ? 0 : n)} style={{ width: 36, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={n <= value ? 'star' : 'star-outline'} size={22} color={n <= value ? colors.star : colors.muted} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function ReviewCard({ booking, onChanged }: { booking: Booking; onChanged: (b: Booking) => void }) {
  const { t } = useTranslation();
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const [aspects, setAspects] = useState<Record<Aspect, number>>({ cleanliness: 0, location: 0, staff: 0, value: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Picked[]>([]);

  /** Before posting, chosen photos wait here; afterwards they are sent as soon as they are chosen. */
  async function addPhotos() {
    const room = REVIEW_PHOTO_MAX - (booking.review?.photos.length ?? picked.length);
    setError(null);
    try {
      const chosen = await choosePhotos(room);
      if (chosen.length === 0) return;
      if (!booking.review) {
        setPicked((now) => [...now, ...chosen].slice(0, REVIEW_PHOTO_MAX));
        return;
      }
      setBusy(true);
      const sent = await sendPhotos(booking, chosen);
      onChanged(sent.booking);
      if (sent.failed) setError(t('review.photos_not_sent'));
    } catch {
      setError(t('review.photos_not_sent'));
    }
    setBusy(false);
  }

  if (booking.review) {
    const photos = booking.review.photos;
    return (
      <View style={{ marginTop: spacing.lg, padding: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface }}>
        <T variant="h3">{t('review.yours')}</T>
        <Stars value={booking.review.rating} />
        {booking.review.text ? <T color={colors.inkSoft}>{booking.review.text}</T> : null}
        <PhotoStrip photos={photos.flatMap((p) => (p.url && p.thumb ? [{ url: p.url, thumb: p.thumb }] : []))} openLabel={t('review.photo_open')} closeLabel={t('review.photo_close')} />
        {photos.map((p, i) => (
          <T key={p.id} variant="small" color={p.status === 'rejected' ? colors.danger : colors.muted} style={{ marginTop: spacing.xs }}>
            {t('review.photo_label', { number: i + 1 })}: {t(`review.photo_${p.status}`)}
          </T>
        ))}
        {photos.length < REVIEW_PHOTO_MAX ? (
          <>
            <T variant="small" color={colors.inkSoft} style={{ marginTop: spacing.md }}>{t('review.photos_public')}</T>
            <Button variant="secondary" icon="camera-outline" title={t('review.add_photos')} onPress={addPhotos} loading={busy} style={{ marginTop: spacing.sm }} />
          </>
        ) : null}
        {error ? <T variant="small" color={colors.danger} style={{ marginTop: spacing.sm }}>✕ {error}</T> : null}
        {booking.review.hotel_reply ? (
          <View style={{ marginTop: spacing.sm, paddingLeft: spacing.md, borderLeftWidth: 3, borderLeftColor: colors.line }}>
            <T variant="label" color={colors.muted}>{t('review.hotel_reply')}</T>
            <T color={colors.inkSoft} style={{ marginTop: 2 }}>{booking.review.hotel_reply.text}</T>
          </View>
        ) : null}
      </View>
    );
  }
  if (!booking.can_review) return null;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const saved = await api.submitReview(booking.id, { rating, text: text.trim(), ...Object.fromEntries(ASPECTS.filter((a) => aspects[a] > 0).map((a) => [a, aspects[a]])) });
      const sent = await sendPhotos(saved, picked);
      setPicked([]);
      setBusy(false);
      if (sent.failed) setError(t('review.photos_not_sent'));
      onChanged(sent.booking);
    } catch (e) {
      setError(
        e instanceof ApiError && e.code === 'NETWORK' ? t('results.offline_body')
          : e instanceof ApiError && e.code === 'ALREADY_REVIEWED' ? t('review.already')
          : t('review.failed'),
      );
      setBusy(false);
    }
  }

  return (
    <View style={{ marginTop: spacing.lg, padding: spacing.lg, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.primarySoft }}>
      <T variant="h3" color={colors.primaryInk}>{t('review.title')}</T>
      <T variant="small" color={colors.inkSoft}>{t('review.subtitle', { hotel: booking.property_name })}</T>
      <View style={{ marginTop: spacing.sm }}><Stars value={rating} onChange={setRating} /></View>
      <T variant="small" color={colors.inkSoft} style={{ marginTop: spacing.md }}>{t('review.rate_more')}</T>
      {ASPECTS.map((a) => <AspectRow key={a} label={t(`review.cat_${a}`)} value={aspects[a]} onChange={(n) => setAspects({ ...aspects, [a]: n })} />)}
      <Field
        label={t('review.comment')}
        value={text}
        onChangeText={setText}
        multiline
        maxLength={1000}
        placeholder={t('review.placeholder')}
        style={{ minHeight: 96, textAlignVertical: 'top', paddingTop: spacing.md }}
      />
      <T variant="small" color={colors.inkSoft}>{t('review.photos_title')}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
        {picked.map((p, i) => (
          <View key={p.uri}>
            <Image source={{ uri: p.uri }} style={TILE} contentFit="cover" />
            <Pressable accessibilityRole="button" accessibilityLabel={t('review.photo_remove')} onPress={() => setPicked((now) => now.filter((_, j) => j !== i))} hitSlop={8} style={{ position: 'absolute', top: 2, right: 2, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.65)' }}>
              <Ionicons name="close" size={18} color="#fff" />
            </Pressable>
          </View>
        ))}
      </View>
      {picked.length < REVIEW_PHOTO_MAX ? <Button variant="secondary" icon="camera-outline" title={t('review.add_photos')} onPress={addPhotos} disabled={busy} style={{ marginTop: spacing.sm }} /> : null}
      <T variant="label" color={colors.muted} style={{ marginTop: spacing.sm }}>{t('review.photos_public')}</T>
      {error ? <T variant="small" color={colors.danger} style={{ marginTop: spacing.sm }}>✕ {error}</T> : null}
      <Button title={t('review.submit')} icon="send" onPress={submit} loading={busy} disabled={rating === 0} style={{ marginTop: spacing.md }} />
    </View>
  );
}
