import { FlatList, Pressable, View } from 'react-native';
import { SEARCH_LIMITS, calendarMonths, canPickDay, pickStay } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { T, colors, radius, spacing } from '@bookdan/ui';
import { ethiopianLine } from './format';

const pad = (n: number) => String(n).padStart(2, '0');

interface Cell { iso: string; day: number }

/** The weeks of one month, Monday first, with empty slots (null) before the 1st. */
function weeksOf(year: number, month: number): (Cell | null)[][] {
  const first = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7; // 0 = Monday
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (Cell | null)[] = Array(first).fill(null);
  for (let d = 1; d <= days; d++) cells.push({ iso: `${year}-${pad(month)}-${pad(d)}`, day: d });
  while (cells.length % 7) cells.push(null);
  const weeks: (Cell | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/**
 * A calendar to pick a stay: tap the check-in day, then the check-out day. A tap on a day before (or on) the check-in starts again.
 * Days that have passed cannot be chosen, a stay starts at most a year ahead and is at most maxNights (the rules are pickStay's, in
 * @bookdan/domain). Months are drawn as they are scrolled to: a long stay can reach two years of them. In Amharic each day also shows
 * its Ethiopian date.
 */
export function DateRangePicker({ start, end, today, maxNights = SEARCH_LIMITS.maxNights, onChange, onTooLong }: {
  start: string | null; end: string | null; today: string; maxNights?: number;
  onChange: (start: string, end: string | null) => void; onTooLong?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'am' ? 'am' : 'en';
  const months = t('months.short', { returnObjects: true }) as unknown as string[];
  const weekdays = t('weekdays.short', { returnObjects: true }) as unknown as string[];

  const tap = (iso: string) => {
    const next = pickStay(start, end, iso, today, maxNights);
    if (!next) return;
    onChange(next.start, next.end);
    if (next.tooLong) onTooLong?.(); // after the change, because a change clears the message
  };

  return (
    <FlatList
      data={calendarMonths(start, end, today, maxNights)}
      keyExtractor={(m) => `${m.year}-${m.month}`}
      extraData={`${start} ${end} ${lang}`}
      initialNumToRender={3}
      windowSize={5}
      contentContainerStyle={{ paddingBottom: spacing.xl }}
      ListHeaderComponent={
        <View style={{ flexDirection: 'row', paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
          {weekdays.map((w) => <T key={w} variant="label" color={colors.muted} style={{ flex: 1, textAlign: 'center' }}>{w}</T>)}
        </View>
      }
      renderItem={({ item: { year, month } }) => (
        <View style={{ marginTop: spacing.lg }}>
          <T variant="h3" style={{ paddingHorizontal: spacing.lg }}>{months[month - 1]} {year}</T>
          {weeksOf(year, month).map((week, wi) => (
            <View key={wi} style={{ flexDirection: 'row', paddingHorizontal: spacing.lg, marginTop: 4 }}>
              {week.map((c, ci) => {
                if (!c) return <View key={ci} style={{ flex: 1, height: 48 }} />;
                const off = !canPickDay(c.iso, start, end, today); // passed, or too far ahead to start a stay there
                const isStart = c.iso === start;
                const isEnd = c.iso === end;
                const inside = !!start && !!end && c.iso > start && c.iso < end;
                const eth = ethiopianLine(c.iso, lang);
                return (
                  <Pressable
                    key={ci}
                    disabled={off}
                    onPress={() => tap(c.iso)}
                    accessibilityRole="button"
                    accessibilityLabel={`${c.day} ${months[month - 1]} ${year}`}
                    accessibilityState={{ selected: isStart || isEnd, disabled: off }}
                    style={{ flex: 1, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: inside ? colors.primarySoft : 'transparent', borderRadius: isStart || isEnd ? radius.md : 0, ...(isStart || isEnd ? { backgroundColor: colors.primary } : null) }}
                  >
                    <T variant="body" color={isStart || isEnd ? colors.onPrimary : off && !inside ? colors.line : colors.ink} style={{ fontWeight: c.iso === today ? '700' : '400' }}>{c.day}</T>
                    {eth ? <T variant="label" color={isStart || isEnd ? colors.onPrimary : colors.muted} style={{ fontSize: 9, lineHeight: 11 }} numberOfLines={1}>{eth.split(' ').slice(0, 2).join(' ').replace(',', '')}</T> : null}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      )}
    />
  );
}
