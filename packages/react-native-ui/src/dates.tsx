import { useEffect, useMemo, useRef, useState } from 'react';
import { I18nManager, Pressable, ScrollView, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { Button, IconButton } from './Button';
import { useUI } from './context';
import { dateOf, digits, firstWeekday, format, monthLength, monthStart, nextMonth, parseDay, parseTime, previousMonth, shift, today, toISO, toTime, yearsAround } from './date';
import { Field, Trigger, type FieldProps } from './Field';
import type { FieldLook } from './frame';
import { Chevron } from './marks';
import { Sheet } from './overlays';
import { Text } from './Text';

interface Range {
  /** The first one that can be chosen, in the same form as `value`. */
  min?: string;
  max?: string;
}

const within = (value: string, { min, max }: Range) => (!min || value >= min) && (!max || value <= max);

export interface CalendarProps extends Range {
  /** `YYYY-MM-DD` */
  value: string | null | undefined;
  onChange: (value: string) => void;
  /** Days that cannot be chosen, such as weekends or booked ones. */
  isDisabled?: (value: string) => boolean;
  style?: StyleProp<ViewStyle>;
}

const ROW = 48;

/** A long list of short choices, opened where the chosen one is. */
function Column({ items, value, onChange, label, columns = 1, height }: { items: Array<{ value: number; label: string; disabled?: boolean }>; value: number; onChange: (value: number) => void; label: string; columns?: number; height: number }) {
  const { theme: { colors, tones: { primary }, radius } } = useUI();
  const row = ROW * Math.max(1, useWindowDimensions().fontScale);
  const list = useRef<{ scrollTo(to: { y: number; animated: boolean }): void }>(null);
  const line = Math.floor(items.findIndex((item) => item.value === value) / columns);
  const placed = useRef(false);
  return (
    <ScrollView
      ref={list}
      nestedScrollEnabled
      accessibilityLabel={label}
      style={{ flex: columns === 1 ? 1 : undefined, height }}
      contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap' }}
      onContentSizeChange={() => {
        if (placed.current) return;
        placed.current = true;
        list.current?.scrollTo({ y: Math.max(0, line * row - (height - row) / 2), animated: false });
      }}
    >
      {items.map((item) => {
        const on = item.value === value;
        return (
          <Pressable
            key={item.value}
            onPress={() => onChange(item.value)}
            disabled={item.disabled}
            accessibilityRole="radio"
            accessibilityLabel={columns === 1 ? `${label}: ${item.label}` : item.label}
            accessibilityState={{ checked: on, disabled: !!item.disabled }}
            style={({ pressed }: { pressed: boolean }) => ({ width: `${100 / columns}%`, height: row, alignItems: 'center', justifyContent: 'center', borderRadius: radius, opacity: item.disabled ? 0.4 : 1, backgroundColor: on ? primary.solid : pressed ? colors.fill : 'transparent' })}
          >
            <Text weight={on ? 'bold' : 'regular'} style={on ? { color: primary.onSolid } : undefined}>{item.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const NOT_DIGITS = /[^\p{Nd}]/gu;

export function Calendar({ value, onChange, min, max, isDisabled, style }: CalendarProps) {
  const { theme: { colors, tones: { primary } }, labels, locale, weekStartsOn, calendar } = useUI();
  const chosen = parseDay(value);
  const now = today();
  // Any day of the month to show.
  const [shown, setShown] = useState(() => {
    const iso = toISO(now);
    return chosen ?? (min && iso < min ? parseDay(min) : max && iso > max ? parseDay(max) : null) ?? now;
  });
  const [years, setYears] = useState(false);
  useEffect(() => {
    const day = parseDay(value);
    if (day) setShown(day);
  }, [value]);

  const start = weekStartsOn ?? firstWeekday(locale);
  const weekdays = useMemo(
    // 2023-01-01 was a Sunday.
    () => Array.from({ length: 7 }, (_, index) => dateOf({ year: 2023, month: 1, day: 1 + ((start + index) % 7) })).map((date) => [format(date, locale, { weekday: 'short' }), format(date, locale, { weekday: 'long' })]),
    [locale, start],
  );
  const { year, month, day: first } = monthStart(shown, calendar);
  const days = useMemo(
    () =>
      Array.from({ length: monthLength({ year, month, day: first }, calendar) }, (_, index) => {
        const day = shift({ year, month, day: first }, index);
        const date = dateOf(day);
        return { iso: toISO(day), text: format(date, locale, { calendar, day: 'numeric' }).replace(NOT_DIGITS, ''), name: format(date, locale, { calendar, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) };
      }),
    [year, month, first, locale, calendar],
  );
  const begin = { year, month, day: first };
  const blanks = (dateOf(begin).getDay() - start + 7) % 7;
  const list = years ? yearsAround(begin, parseDay(min) ?? { ...now, year: now.year - 100 }, parseDay(max) ?? { ...now, year: now.year + 50 }, locale, calendar) : null;
  const monthName = format(dateOf(begin), locale, { calendar, month: 'long', year: 'numeric' });
  // Seven columns, and always six weeks, so that nothing jumps from month to month.
  const cell = { width: `${100 / 7}%`, minHeight: 44, alignItems: 'center', justifyContent: 'center' };
  return (
    <View style={style}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <IconButton label={labels.previousMonth} disabled={!!min && days[0].iso <= min} onPress={() => setShown(previousMonth(begin, calendar))} icon={({ color }) => <Chevron color={color} direction="back" />} />
        <Pressable onPress={() => setYears(!years)} accessibilityRole="button" accessibilityLabel={`${monthName}, ${labels.chooseYear}`} accessibilityState={{ expanded: years }} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, flexShrink: 1 }}>
          <Text weight="bold" accessibilityLiveRegion="polite">{monthName}</Text>
          <Chevron color={colors.mutedText} direction="down" />
        </Pressable>
        <IconButton label={labels.nextMonth} disabled={!!max && days[days.length - 1].iso >= max} onPress={() => setShown(nextMonth(begin, calendar))} icon={({ color }) => <Chevron color={color} direction="forward" />} />
      </View>
      {list ? (
        <Column
          label={labels.chooseYear}
          columns={calendar ? 3 : 4}
          height={7 * 44}
          value={0}
          items={list.years}
          onChange={(to) => {
            // The same month, or the nearest one with a day to choose.
            const there = list.monthIn(to);
            const last = toISO(shift(nextMonth(there, calendar), -1));
            setShown((min && last < min && parseDay(min)) || (max && toISO(there) > max && parseDay(max)) || there);
            setYears(false);
          }}
        />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start', minHeight: 7 * 44 }}>
          {weekdays.map(([short, long]) => (
            <View key={long} style={cell}>
              <Text size="xs" tone="muted" accessibilityLabel={long} numberOfLines={1} maxFontSizeMultiplier={1.3}>{short}</Text>
            </View>
          ))}
          {Array.from({ length: blanks }, (_, index) => <View key={`blank ${index}`} style={cell} />)}
          {days.map(({ iso, text, name }) => {
            const on = iso === value;
            const off = !within(iso, { min, max }) || !!isDisabled?.(iso);
            return (
              <Pressable key={iso} onPress={() => onChange(iso)} disabled={off} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: on, disabled: off }} style={cell}>
                {({ pressed }: { pressed: boolean }) => (
                  <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: iso === toISO(now) ? primary.text : 'transparent', backgroundColor: on ? primary.solid : pressed ? colors.fill : 'transparent', opacity: off ? 0.4 : 1 }}>
                    <Text maxFontSizeMultiplier={1.5} weight={on ? 'bold' : 'regular'} style={on ? { color: primary.onSolid } : undefined}>{text}</Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

interface PickerProps extends FieldProps, FieldLook, Range {
  /** Needed: it is also the title of the sheet. */
  label: string;
  value: string | null | undefined;
  placeholder?: string;
  testID?: string;
}

/** With `clearable` the value can be taken away again, and `onChange` gets `null`. */
type Clearable = { clearable?: false; onChange: (value: string) => void } | { clearable: true; onChange: (value: string | null) => void };

export type DatePickerProps = PickerProps & Clearable & {
  isDisabled?: (value: string) => boolean;
  /** How the date is written in the field. */
  format?: Intl.DateTimeFormatOptions;
};

const DATE: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' };

export function DatePicker({ value, onChange, clearable, min, max, isDisabled, format: written = DATE, placeholder = '', testID, ...field }: DatePickerProps) {
  const { labels, locale, calendar } = useUI();
  const [open, setOpen] = useState(false);
  const day = parseDay(value);
  return (
    <Field {...field}>
      <Trigger field={field} testID={testID} open={open} onPress={() => setOpen(true)} placeholder={placeholder} text={day ? format(dateOf(day), locale, { calendar, ...written }) : ''} />
      <Sheet visible={open} onClose={() => setOpen(false)} title={field.label}>
        <Calendar
          {...{ value, min, max, isDisabled }}
          onChange={(next) => {
            setOpen(false);
            if (next !== value) onChange(next);
          }}
        />
        {clearable && day ? (
          <Button
            variant="ghost"
            onPress={() => {
              setOpen(false);
              (onChange as (value: null) => void)(null);
            }}
          >
            {labels.clear}
          </Button>
        ) : null}
      </Sheet>
    </Field>
  );
}

export type TimePickerProps = PickerProps & Clearable & {
  /** Minutes between two choices. Default 5. */
  step?: number;
};

export function TimePicker({ value, onChange, clearable, min, max, step = 5, placeholder = '', testID, ...field }: TimePickerProps) {
  const { labels, locale, clock24 } = useUI();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<[number, number]>([0, 0]);
  const write = (hour: number, minute: number, options: Intl.DateTimeFormatOptions) => format(dateOf({ year: 2023, month: 1, day: 1 }, hour, minute), locale, clock24 === undefined ? options : { ...options, hourCycle: clock24 ? 'h23' : 'h12' });
  const time = parseTime(value);
  const own = time?.[1];
  const minutes = useMemo(() => {
    const all = Array.from({ length: Math.ceil(60 / step) }, (_, index) => index * step);
    // A value between two steps can be kept.
    return own !== undefined && !all.includes(own) ? [...all, own].sort((a, b) => a - b) : all;
  }, [step, own]);
  const possible = (hour: number) => minutes.filter((minute) => within(toTime(hour, minute), { min, max }));
  const choose = (hour: number, minute: number) => {
    const free = possible(hour);
    setDraft([hour, free.includes(minute) ? minute : (free[0] ?? minute)]);
  };
  const begin = () => {
    const now = new Date();
    const [hour, minute] = time ?? [now.getHours(), Math.floor(now.getMinutes() / step) * step];
    const hours = Array.from({ length: 24 }, (_, index) => index).filter((index) => possible(index).length);
    choose(hours.includes(hour) ? hour : (hours[0] ?? hour), minute);
    setOpen(true);
  };
  return (
    <Field {...field}>
      <Trigger field={field} testID={testID} open={open} onPress={begin} placeholder={placeholder} text={time ? write(time[0], time[1], { hour: 'numeric', minute: '2-digit' }) : ''} />
      <Sheet visible={open} onClose={() => setOpen(false)} title={field.label}>
        {/* A time is written from left to right in Arabic and Hebrew too. */}
        <View style={{ flexDirection: I18nManager.isRTL ? 'row-reverse' : 'row', gap: 16 }}>
          <Column label={labels.hour} height={ROW * 5} value={draft[0]} onChange={(hour) => choose(hour, draft[1])} items={Array.from({ length: 24 }, (_, hour) => ({ value: hour, label: write(hour, 0, { hour: 'numeric' }), disabled: !possible(hour).length }))} />
          <Column label={labels.minute} height={ROW * 5} value={draft[1]} onChange={(minute) => choose(draft[0], minute)} items={minutes.map((minute) => ({ value: minute, label: digits(minute, locale, 2), disabled: !within(toTime(draft[0], minute), { min, max }) }))} />
        </View>
        <Button
          disabled={!within(toTime(...draft), { min, max })}
          onPress={() => {
            setOpen(false);
            const next = toTime(...draft);
            if (!time || next !== toTime(...time)) onChange(next);
          }}
        >
          {labels.done}
        </Button>
        {clearable && time ? (
          <Button
            variant="ghost"
            onPress={() => {
              setOpen(false);
              (onChange as (value: null) => void)(null);
            }}
          >
            {labels.clear}
          </Button>
        ) : null}
      </Sheet>
    </Field>
  );
}
