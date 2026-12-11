import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Modal, NativeScrollEvent, NativeSyntheticEvent, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from '@bookdan/i18n';
import { T, spacing } from '@bookdan/ui';
import { Photo } from './Photo';

/**
 * The hotel's photos side by side: swipe through them, dots show where you are, and tapping a photo (or the "N photos" badge) opens
 * them full screen at that photo. Closing the full-screen view leaves the carousel on the photo looked at last.
 * A hotel without photos shows its coloured placeholder.
 */
export function PhotoCarousel({ photos, accent, name, width, height }: { photos: string[]; accent?: string; name: string; width: number; height: number }) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const strip = useRef<ScrollView>(null);
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
  const close = (last: number) => {
    setOpen(false);
    setIndex(last);
  };
  // Once the full-screen view has closed, the strip shows the photo the guest stopped at (after the render, so it also works on the web).
  useEffect(() => {
    if (open) return;
    const id = requestAnimationFrame(() => strip.current?.scrollTo({ x: index * width, animated: false }));
    return () => cancelAnimationFrame(id);
  }, [open, index, width]);

  if (photos.length === 0) return <Photo uri={null} accent={accent} name={name} style={{ width, height }} />;
  return (
    <View style={{ width, height }}>
      <ScrollView ref={strip} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onEnd} scrollEventThrottle={32}>
        {photos.map((uri, i) => (
          // A tap opens the gallery at this photo; a swipe still pages (the press is cancelled when the strip scrolls).
          <Pressable key={uri} accessibilityRole="imagebutton" accessibilityLabel={t('property.gallery_of', { i: i + 1, n: photos.length })} onPress={() => { setIndex(i); setOpen(true); }}>
            <Photo uri={uri} accent={accent} name={name} style={{ width, height }} />
          </Pressable>
        ))}
      </ScrollView>
      {photos.length > 1 ? (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 40, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
          {photos.slice(0, 12).map((_, i) => (
            <View key={i} style={{ width: i === index ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: i === index ? '#fff' : 'rgba(255,255,255,0.55)' }} />
          ))}
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('property.photos', { count: photos.length })}
        onPress={() => setOpen(true)}
        style={{ position: 'absolute', bottom: 40, right: spacing.lg, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, minHeight: 32 }}
      >
        <T variant="label" color="#fff">{t('property.photos', { count: photos.length })}</T>
        <Ionicons name="expand-outline" size={14} color="#fff" />
      </Pressable>

      <PhotoGallery photos={photos} visible={open} initialIndex={index} accent={accent} name={name} onClose={close} />
    </View>
  );
}

const MAX_ZOOM = 3; // iOS pinch
const TAP_ZOOM = 2; // Android and web double tap
const DOUBLE_TAP_MS = 300;

/**
 * One photo of the gallery that can be zoomed. On iOS it is a nested ScrollView, so pinching zooms natively and a zoomed photo pans
 * before the gallery pages. Android and the web have no ScrollView zoom (and pinch needs a native gesture module this app does not
 * ship), so there a double tap shows the photo at twice the size to pan around, and a second double tap goes back; swiping between
 * photos is paused while zoomed so a pan never flips the page.
 */
function ZoomablePhoto({ uri, accent, name, width, height, zoomed, onZoomed }: {
  uri: string; accent?: string; name: string; width: number; height: number; zoomed: boolean; onZoomed: (z: boolean) => void;
}) {
  const lastTap = useRef(0);
  const across = useRef<ScrollView>(null);
  const down = useRef<ScrollView>(null);
  if (Platform.OS === 'ios') {
    return (
      <ScrollView
        style={{ width, height }}
        contentContainerStyle={{ width, height }}
        maximumZoomScale={MAX_ZOOM}
        minimumZoomScale={1}
        bouncesZoom
        centerContent
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={64}
        onScroll={(e) => { const z = (e.nativeEvent.zoomScale ?? 1) > 1.01; if (z !== zoomed) onZoomed(z); }}
      >
        <Photo uri={uri} accent={accent} name={name} style={{ width, height }} />
      </ScrollView>
    );
  }
  const tap = () => {
    const now = Date.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      lastTap.current = 0;
      onZoomed(!zoomed);
    } else {
      lastTap.current = now;
    }
  };
  if (!zoomed) {
    return (
      <Pressable onPress={tap} style={{ width, height }}>
        <Photo uri={uri} accent={accent} name={name} style={{ width, height }} />
      </Pressable>
    );
  }
  // Zoomed: the photo at TAP_ZOOM size inside a sideways and an up-down scroller, opened at its centre (moved there once laid out:
  // contentOffset is not applied everywhere).
  const w = width * TAP_ZOOM;
  const h = height * TAP_ZOOM;
  return (
    <ScrollView
      ref={across}
      horizontal
      nestedScrollEnabled
      style={{ width, height, flexGrow: 0 }}
      onLayout={() => across.current?.scrollTo({ x: (w - width) / 2, animated: false })}
      showsHorizontalScrollIndicator={false}
    >
      <ScrollView
        ref={down}
        nestedScrollEnabled
        style={{ width: w, height, flexGrow: 0 }}
        onLayout={() => down.current?.scrollTo({ y: (h - height) / 2, animated: false })}
        showsVerticalScrollIndicator={false}
      >
        <Pressable onPress={tap}>
          <Photo uri={uri} accent={accent} name={name} style={{ width: w, height: h }} />
        </Pressable>
      </ScrollView>
    </ScrollView>
  );
}

/**
 * The photos full screen: swipe sideways, "3 of 12" shows where you are, and the strip of small pictures jumps to one. It opens at
 * initialIndex every time it is shown, and onClose gets the photo the guest was on, so the carousel behind can follow.
 */
export function PhotoGallery({ photos, visible, initialIndex = 0, accent, name, onClose }: {
  photos: string[]; visible: boolean; initialIndex?: number; accent?: string; name: string; onClose: (lastIndex: number) => void;
}) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const height = Math.round((width * 3) / 4);
  const pager = useRef<ScrollView>(null);
  const start = Math.min(Math.max(initialIndex, 0), Math.max(photos.length - 1, 0));
  const [index, setIndex] = useState(start);
  const [zoomed, setZoomed] = useState(false);
  const placed = useRef(false); // the pager has been moved to the starting photo for this opening
  const [pageHeight, setPageHeight] = useState(0); // each page fills the pager, so the photo sits in the middle (the web wraps pages)
  // Each time it opens: at the photo asked for, not zoomed.
  useEffect(() => {
    if (!visible) return;
    placed.current = false;
    setIndex(start);
    setZoomed(false);
  }, [visible, start]);
  const jump = (i: number, animated = true) => {
    setIndex(i);
    setZoomed(false);
    pager.current?.scrollTo({ x: i * width, animated });
  };
  const close = () => onClose(index);
  return (
    <Modal visible={visible} animationType="fade" onRequestClose={close}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: spacing.lg }}>
          <T color="#fff">{t('property.gallery_of', { i: index + 1, n: photos.length })}</T>
          <Pressable accessibilityRole="button" accessibilityLabel={t('property.close')} onPress={close} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={28} color="#fff" />
          </Pressable>
        </View>
        <ScrollView
          ref={pager}
          horizontal
          pagingEnabled
          scrollEnabled={!zoomed}
          showsHorizontalScrollIndicator={false}
          contentOffset={{ x: start * width, y: 0 }}
          // contentOffset is iOS only: elsewhere the pager is moved to the starting photo once it has a size.
          onLayout={(e) => {
            setPageHeight(e.nativeEvent.layout.height);
            if (!placed.current) { placed.current = true; pager.current?.scrollTo({ x: start * width, animated: false }); }
          }}
          onMomentumScrollEnd={(e) => { const i = Math.round(e.nativeEvent.contentOffset.x / width); if (i !== index) { setIndex(i); setZoomed(false); } }}
          style={{ flex: 1 }}
        >
          {photos.map((uri, i) => (
            <View key={uri} style={{ width, height: pageHeight || undefined, justifyContent: 'center' }}>
              <ZoomablePhoto uri={uri} accent={accent} name={name} width={width} height={height} zoomed={zoomed && i === index} onZoomed={setZoomed} />
            </View>
          ))}
        </ScrollView>
        {photos.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: spacing.xs, padding: spacing.md, alignItems: 'center' }}>
            {photos.map((uri, i) => (
              <Pressable key={uri} accessibilityRole="button" accessibilityLabel={t('property.gallery_of', { i: i + 1, n: photos.length })} onPress={() => jump(i)} style={{ borderWidth: 2, borderColor: i === index ? '#fff' : 'transparent', borderRadius: 6, opacity: i === index ? 1 : 0.6 }}>
                <Photo uri={uri} accent={accent} name={name} style={{ width: 64, height: 48, borderRadius: 4 }} />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}
