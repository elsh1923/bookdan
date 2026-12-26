// The three places most guests start from, as stamps laid by hand: one large, two small. Tapping one shows its stays.
import { View, useWindowDimensions } from 'react-native';
import { useTranslation } from '@bookdan/i18n';
import { PressableScale, spacing } from '@bookdan/ui';
import { Stamp } from './PostcardArt';

const MAX_WIDTH = 420;

export function DestinationStamps({ onPick }: { onPick: (city: 'Lalibela' | 'Bahir Dar' | 'Addis Ababa') => void }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const column = Math.min(width, MAX_WIDTH) - spacing.lg * 2;
  const small = Math.floor((column - spacing.md) / 2);
  return (
    <View style={{ width: column, alignSelf: 'center', gap: spacing.lg }}>
      <PressableScale accessibilityRole="button" accessibilityLabel={`${t('welcome.city_lalibela')}, ${t('welcome.city_lalibela_line')}`} scaleTo={0.98} onPress={() => onPick('Lalibela')}>
        <Stamp city="lalibela" name={t('welcome.city_lalibela')} line={t('welcome.city_lalibela_line')} width={column} tilt={-1.4} />
      </PressableScale>
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <PressableScale accessibilityRole="button" accessibilityLabel={`${t('welcome.city_bahir')}, ${t('welcome.city_bahir_line')}`} scaleTo={0.97} onPress={() => onPick('Bahir Dar')}>
          <Stamp city="bahir" name={t('welcome.city_bahir')} width={small} tilt={2} />
        </PressableScale>
        <PressableScale accessibilityRole="button" accessibilityLabel={`${t('welcome.city_addis')}, ${t('welcome.city_addis_line')}`} scaleTo={0.97} onPress={() => onPick('Addis Ababa')}>
          <Stamp city="addis" name={t('welcome.city_addis')} width={small} tilt={-2.2} />
        </PressableScale>
      </View>
    </View>
  );
}
