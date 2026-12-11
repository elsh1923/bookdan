import { Alert, Platform } from 'react-native';

/**
 * Asks before doing something that cannot be undone from here. On a phone: the system alert with Cancel and the action. On the web, where
 * React Native's Alert shows nothing, the browser's own confirm box.
 */
export function confirmAction(opts: { title: string; body: string; confirm: string; cancel: string; destructive?: boolean; onConfirm: () => void }) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm(`${opts.title}\n\n${opts.body}`)) opts.onConfirm();
    return;
  }
  Alert.alert(opts.title, opts.body, [
    { text: opts.cancel, style: 'cancel' },
    { text: opts.confirm, style: opts.destructive ? 'destructive' : 'default', onPress: opts.onConfirm },
  ]);
}
