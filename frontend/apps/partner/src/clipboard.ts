import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

type ClipboardModule = { setStringAsync(text: string, options: object): Promise<boolean> };

/**
 * Copies text. On the web: the browser's clipboard. On a phone: the clipboard module only if this build has it. It is looked up, not
 * imported, so an over-the-air update never crashes an older build that lacks it. Returns false when it could not copy: then the
 * caller lets the person press and hold the text instead.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web') {
      if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return false;
      await navigator.clipboard.writeText(text);
      return true;
    }
    const native = requireOptionalNativeModule<ClipboardModule>('ExpoClipboard');
    if (!native) return false;
    await native.setStringAsync(text, {});
    return true;
  } catch {
    return false;
  }
}
