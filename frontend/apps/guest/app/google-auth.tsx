import * as WebBrowser from 'expo-web-browser';
import { ActivityIndicator, View } from 'react-native';
import { colors } from '@bookdan/ui';

// Google sends the browser back here after Continue with Google on the web; this hands the answer to the page that opened Google
// (src/google.ts) and closes the pop-up. On a phone Google returns to the app directly and this page is never shown.
WebBrowser.maybeCompleteAuthSession();

export default function GoogleAuthReturn() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}
