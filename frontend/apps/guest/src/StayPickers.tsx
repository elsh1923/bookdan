import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { SEARCH_LIMITS, nightsBetween } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { Button, ScreenHeader, T, colors, radius, spacing } from '@bookdan/ui';
import { DateRangePicker } from './DateRangePicker';
import { shortDate } from './format';
import { RepeatButton } from './RepeatButton';

// The pickers of a stay (dates; rooms, adults and children), shared by the Search screen and the hotel page.

export function Counter({ label, value, onChange, min, max }: { label: string; value: string; onChange: (d: number) => void; min?: boolean; max?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56, borderBottomWidth: 1, borderBottomColor: colors.line }}>
      <T variant="h3">{label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <RepeatButton label={`${label} -`} disabled={min} onStep={() => onChange(-1)} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: min ? 0.3 : 1 }}>
          <T variant="h2" color={colors.primaryInk}>−</T>
        </RepeatButton>
        <T variant="h3" style={{ minWidth: 36, textAlign: 'center' }}>{value}</T>
        <RepeatButton label={`${label} +`} disabled={max} onStep={() => onChange(1)} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: max ? 0.3 : 1 }}>
          <T variant="h2" color={colors.primaryInk}>+</T>
        </RepeatButton>
      </View>
    </View>
  );
}

/** The calendar screen: what to tap next, the nights chosen, and Done once both days are set. */
export function DatesSheet({ today, start, end, onClose, onDone }: { today: string; start: string; end: string; onClose: () => void; onDone: (s: string, e: string) => void }) {
  const { t } = useTranslation();
  const [s, setS] = useState<string | null>(start);
  const [e, setE] = useState<string | null>(end);
  const [long, setLong] = useState(false);
  const months = t('months.short', { returnObjects: true }) as unknown as string[];
  const hint = !s || e ? t('search.date_pick_start') : t('search.date_pick_end');
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader compact title={t('search.date_title')} onBack={onClose} backLabel={t('common.cancel')} backIcon="close" />
      <T variant="small" color={long ? colors.danger : colors.inkSoft} style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>{long ? t('search.date_max') : hint}</T>
      <View style={{ flex: 1 }}>
        <DateRangePicker start={s} end={e} today={today} maxNights={SEARCH_LIMITS.maxNights} onChange={(a, b) => { setS(a); setE(b); setLong(false); }} onTooLong={() => setLong(true)} />
      </View>
      <View style={{ padding: spacing.lg, borderTopWidth: 1, borderTopColor: colors.line }}>
        <Button
          title={s && e ? `${t('search.date_done')} · ${shortDate(s, months)} – ${shortDate(e, months)} · ${t('common.night', { count: nightsBetween(s, e) })}` : t('search.date_done')}
          disabled={!s || !e}
          onPress={() => s && e && onDone(s, e)}
        />
      </View>
    </View>
  );
}

export interface Party { rooms: number; adults: number; children: number }

/** Rooms, adults and children as a bottom sheet. Each room needs an adult, so adults never go below the rooms. */
export function GuestsSheet({ visible, value, onChange, onClose }: { visible: boolean; value: Party; onChange: (p: Party) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const { rooms, adults, children } = value;
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={onClose} />
      <View style={{ backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.xl, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        <T variant="h2">{t('search.travellers')}</T>
        <Counter label={t('search.rooms')} value={String(rooms)} min={rooms <= 1} max={rooms >= SEARCH_LIMITS.maxRooms} onChange={(d) => { const n = rooms + d; onChange({ ...value, rooms: n, adults: Math.max(adults, n) }); }} />
        <Counter label={t('search.adults_label')} value={String(adults)} min={adults <= rooms} max={adults >= SEARCH_LIMITS.maxAdults} onChange={(d) => onChange({ ...value, adults: adults + d })} />
        <Counter label={t('search.children_label')} value={String(children)} min={children <= 0} max={children >= SEARCH_LIMITS.maxChildren} onChange={(d) => onChange({ ...value, children: children + d })} />
        <T variant="small" color={colors.muted} style={{ marginTop: spacing.sm }}>{t('search.children_hint')}</T>
        <Button title={t('search.date_done')} onPress={onClose} style={{ marginTop: spacing.lg }} />
      </View>
    </Modal>
  );
}
