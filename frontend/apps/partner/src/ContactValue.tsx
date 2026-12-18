import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { dialLink } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { T, colors, spacing } from '@bookdan/ui';
import { copyText } from './clipboard';

/**
 * How to reach a guest: the number (or email) as selectable text, a Call button when it is a phone number, and a Copy button.
 * Calling opens the phone app with `tel:`; copying uses the clipboard only where this build has it (see clipboard.ts), and where it
 * does not, or the phone app cannot open, the person is told to press and hold the text instead. It adds no native package.
 */
export function ContactValue({ value }: { value: string }) {
  const { t } = useTranslation();
  const [state, setState] = useState<'idle' | 'copied' | 'hold' | 'call_failed'>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setState('idle'), 3000);
    return () => clearTimeout(timer);
  }, [state]);

  const tel = dialLink(value);

  async function call() {
    if (!tel) return;
    try {
      await Linking.openURL(tel);
    } catch {
      setState('call_failed');
    }
  }
  async function copy() {
    setState((await copyText(value)) ? 'copied' : 'hold');
  }

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <T selectable style={{ flex: 1 }}>{value}</T>
        {tel ? (
          <Pressable onPress={call} accessibilityRole="button" accessibilityLabel={`${t('partner.call_number')} ${value}`} hitSlop={8} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="call" size={20} color={colors.primaryInk} />
          </Pressable>
        ) : null}
        <Pressable onPress={copy} accessibilityRole="button" accessibilityLabel={`${t('common.copy')} ${value}`} hitSlop={8} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={state === 'copied' ? 'checkmark' : 'copy-outline'} size={20} color={state === 'copied' ? colors.success : colors.primaryInk} />
        </Pressable>
      </View>
      {state !== 'idle' ? (
        <T variant="small" accessibilityLiveRegion="polite" color={state === 'copied' ? colors.success : colors.inkSoft}>
          {t(state === 'copied' ? 'common.copied' : state === 'hold' ? 'common.copy_hold' : 'partner.call_failed')}
        </T>
      ) : null}
    </View>
  );
}
