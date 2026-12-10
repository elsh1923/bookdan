import { Ionicons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bookingTabIndicator, type BookingTabIndicator } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { colors, dark, fonts } from '@bookdan/ui';
import { useAuth } from '../../src/auth';
import { useBookings } from '../../src/queries';
import { usePrefs } from '../../src/store';

const icon = (name: keyof typeof Ionicons.glyphMap) => ({ color, size }: { color: ColorValue; size: number }) => (
  <Ionicons name={name} size={size} color={color} />
);

function BookingsTabIcon({ color, size, indicator }: { color: ColorValue; size: number; indicator: BookingTabIndicator }) {
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (indicator !== 'held') {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.35, duration: 750, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(pulse, { toValue: 1, duration: 750, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [indicator, pulse]);

  return (
    <View style={{ width: size + 8, height: size + 4, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="receipt-outline" size={size} color={color} />
      {indicator !== 'none' ? (
        <Animated.View
          style={{
            position: 'absolute',
            top: 0,
            right: 1,
            width: 9,
            height: 9,
            borderRadius: 4.5,
            backgroundColor: indicator === 'held' ? colors.gold : colors.primary,
            borderWidth: 1.5,
            borderColor: dark.surface,
            transform: [{ scale: pulse }],
          }}
        />
      ) : null}
    </View>
  );
}

export default function TabsLayout() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const onboarded = usePrefs((s) => s.onboarded);
  const token = useAuth((s) => s.token);
  const bookings = useBookings(!!token && onboarded);
  if (!onboarded) return <Redirect href="/welcome" />;

  const indicator: BookingTabIndicator = token
    ? bookingTabIndicator(bookings.data ?? [], bookings.dataUpdatedAt ? Math.max(0, Date.now() - bookings.dataUpdatedAt) : 0)
    : 'none';

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'fade',
        sceneStyle: { backgroundColor: colors.background },
        // Deep navy bar with a soft terracotta active tab, on every tab screen.
        tabBarActiveTintColor: dark.accent,
        tabBarInactiveTintColor: dark.muted,
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 11, marginBottom: 2 },
        tabBarStyle: { height: 70 + insets.bottom, paddingBottom: Math.max(insets.bottom, 8), paddingTop: 8, backgroundColor: dark.surface, borderTopColor: dark.line },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('tabs.search'), tabBarIcon: icon('home-outline') }} />
      <Tabs.Screen name="wishlist" options={{ title: t('tabs.wishlists'), tabBarIcon: icon('heart-outline') }} />
      <Tabs.Screen
        name="bookings"
        options={{
          title: t('tabs.bookings'),
          tabBarIcon: ({ color, size }) => <BookingsTabIcon color={color} size={size} indicator={indicator} />,
        }}
      />
      <Tabs.Screen name="profile" options={{ title: t('tabs.profile'), tabBarIcon: icon('person-outline') }} />
    </Tabs>
  );
}
