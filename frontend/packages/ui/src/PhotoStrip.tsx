import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, spacing } from './theme';

/** Small square photos, one tap to see one large, the same in both apps. The words come from the app (they are translated there). */
export function PhotoStrip({ photos, openLabel, closeLabel }: { photos: { url: string; thumb: string }[]; openLabel: string; closeLabel: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  if (photos.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
      {photos.map((p) => (
        <Pressable key={p.url} accessibilityRole="button" accessibilityLabel={openLabel} onPress={() => setOpen(p.url)}>
          <Image source={{ uri: p.thumb }} style={{ width: 84, height: 84, borderRadius: radius.md, backgroundColor: colors.line }} />
        </Pressable>
      ))}
      <Modal visible={open !== null} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', paddingTop: insets.top, paddingBottom: insets.bottom }}>
          <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} onPress={() => setOpen(null)} style={{ alignSelf: 'flex-end', width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={28} color="#fff" />
          </Pressable>
          {open ? <Image source={{ uri: open }} style={{ flex: 1 }} resizeMode="contain" /> : null}
        </View>
      </Modal>
    </View>
  );
}
