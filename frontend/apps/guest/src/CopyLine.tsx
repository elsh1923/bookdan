import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from '@bookdan/i18n';
import { T, colors, spacing } from '@bookdan/ui';
import { copyText } from './clipboard';

/**
 * A label and a value the guest may need to give someone (a booking reference, the hotel's number). Tapping copies it and says
 * "Copied"; where copying is not possible the value can be selected (press and hold) and the guest is told so.
 */
export function CopyLine({ label, value }: { label: string; value: string }) {
  const { t } = useTranslation();
  const [state, setState] = useState<'idle' | 'copied' | 'hold'>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setState('idle'), 2500);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    setState((await copyText(value)) ? 'copied' : 'hold');
  }

  return (
    <View style={{ paddingVertical: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <T color={colors.inkSoft} style={{ marginRight: spacing.md }}>{label}</T>
        <T selectable style={{ flex: 1, textAlign: 'right' }}>{value}</T>
        <Pressable
          onPress={copy}
          accessibilityRole="button"
          accessibilityLabel={`${t('common.copy')} ${label}`}
          hitSlop={10}
          style={{ marginLeft: spacing.sm, minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name={state === 'copied' ? 'checkmark' : 'copy-outline'} size={18} color={state === 'copied' ? colors.success : colors.primaryInk} />
        </Pressable>
      </View>
      {state !== 'idle' ? (
        <T variant="small" accessibilityLiveRegion="polite" color={state === 'copied' ? colors.success : colors.inkSoft} style={{ textAlign: 'right' }}>
          {state === 'copied' ? t('common.copied') : t('common.copy_hold')}
        </T>
      ) : null}
    </View>
  );
}
