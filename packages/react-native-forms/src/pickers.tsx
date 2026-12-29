import { useMemo, useState } from 'react';
import { FlatList, I18nManager, Keyboard, Pressable, Text, View } from 'react-native';
import { digits, firstWeekday, format, monthLength, monthStart, nextMonth, previousMonth, yearsAround } from './calendar';
import { dateOf, dayFor, parseDay, parseTime, shift, toISO, toTime } from './day';
import { bold, Button, Column, Mark, nameOf, Search, Sheet, small, Trigger, words, type Part } from './parts';

/** Opens a sheet, and takes the keyboard away from the field before. */
function useSheet({ state: { id }, form: { engine } }: Part) {
  const [open, setOpen] = useState(false);
  return { open, show: () => { Keyboard.dismiss(); setOpen(true); }, close: () => { setOpen(false); engine.leave(id); } };
}

/** `Zurich` finds `Zürich`. */
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function Menu(part: Part) {
  const { state, form } = part;
  const { id, field, value } = state;
  const { look, engine, labels } = form;
  const { open, show, close } = useSheet(part);
  const [wanted, setWanted] = useState('');
  const options = state.options ?? [];
  const several = field.type === 'choices';
  const searched = options.length > 8;
  const chosen = several ? ((value as Array<string | number> | undefined) ?? []) : value === undefined ? [] : [value];
  const full = field.type === 'choices' && field.maxChoices !== undefined && chosen.length >= field.maxChoices;
  // Until the options are there, the answer itself is better than nothing.
  const text = state.options ? options.filter((option) => chosen.includes(option.value)).map((option) => option.label).join(', ') : chosen.join(', ');
  const found = wanted ? options.filter((option) => plain(option.label).includes(plain(wanted.trim()))) : options;
  const end = () => { close(); setWanted(''); };
  return (
    <>
      <Trigger {...part} open={open} onPress={show} text={text} disabled={!state.options} />
      <Sheet form={form} title={nameOf(state)} open={open && !!state.options} onClose={end} tall={searched}>
        {searched ? <Search form={form} text={wanted} onChange={setWanted} /> : null}
        <FlatList
          data={[...found]}
          extraData={value}
          keyExtractor={(option) => String(option.value)}
          keyboardShouldPersistTaps="handled"
          style={{ flexGrow: searched ? 1 : 0, flexShrink: 1 }}
          ListEmptyComponent={<Text accessibilityLiveRegion="polite" style={small(look, { padding: 12 })}>{labels.nothingFound}</Text>}
          renderItem={({ item }) => {
            const on = chosen.includes(item.value);
            const off = !on && full;
            return (
              <Pressable
                testID={`${id}-${item.value}`}
                accessibilityRole={several ? 'checkbox' : 'radio'}
                accessibilityState={{ checked: on, disabled: off }}
                disabled={off}
                onPress={() => {
                  if (several) return engine.set(id, on ? chosen.filter((one) => one !== item.value) : inOrder([...chosen, item.value], options));
                  engine.set(id, on && !state.required ? undefined : item.value);
                  end();
                }}
                style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingVertical: 8, borderRadius: look.radius, opacity: off ? 0.5 : 1, backgroundColor: on ? look.colors.chosen : pressed ? look.colors.pressed : 'transparent' })}
              >
                <Mark look={look} on={on} several={several} />
                <Text style={words(look, { flex: 1 })}>{item.label}</Text>
              </Pressable>
            );
          }}
        />
        {several ? <Button look={look} main testID="sheet-done" label={labels.done} onPress={end} /> : null}
      </Sheet>
    </>
  );
}

/** As in the form, whatever was pressed first. */
export const inOrder = (values: unknown[], options: ReadonlyArray<{ value: string | number }>) => options.map((option) => option.value).filter((one) => values.includes(one));

const NOT_DIGITS = /[^\p{Nd}]/gu;

function Calendar({ value, min, max, form, onChange }: { value?: string; min?: string; max?: string; form: Part['form']; onChange(value: string): void }) {
  const { look, labels, locale, calendar, today } = form;
  const now = today();
  const chosen = parseDay(value);
  // Any day of the month to show.
  const [shown, setShown] = useState(() => {
    const iso = toISO(now);
    return chosen ?? (min && iso < min ? parseDay(min) : max && iso > max ? parseDay(max) : null) ?? now;
  });
  const [years, setYears] = useState(false);
  const start = firstWeekday(locale);
  // 2023-01-01 was a Sunday.
  const weekdays = useMemo(() => Array.from({ length: 7 }, (_, index) => dateOf({ year: 2023, month: 1, day: 1 + ((start + index) % 7) })).map((date) => [format(date, locale, { weekday: 'short' }), format(date, locale, { weekday: 'long' })]), [locale, start]);
  const begin = monthStart(shown, calendar);
  const days = Array.from({ length: monthLength(begin, calendar) }, (_, index) => {
    const day = shift(begin, index);
    const date = dateOf(day);
    return { iso: toISO(day), text: format(date, locale, { calendar, day: 'numeric' }).replace(NOT_DIGITS, ''), name: format(date, locale, { calendar, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) };
  });
  const list = years ? yearsAround(begin, parseDay(min) ?? { ...now, year: now.year - 100 }, parseDay(max) ?? { ...now, year: now.year + 50 }, locale, calendar) : null;
  const month = format(dateOf(begin), locale, { calendar, month: 'long', year: 'numeric' });
  // Seven columns, and always six weeks, so that nothing jumps from month to month.
  const cell = { width: `${100 / 7}%`, minHeight: 44, alignItems: 'center', justifyContent: 'center' };
  const arrow = (testID: string, label: string, sign: string, disabled: boolean, to: () => void) => (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={to} style={({ pressed }) => ({ width: 48, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: look.radius, opacity: disabled ? 0.3 : 1, backgroundColor: pressed ? look.colors.pressed : 'transparent' })}>
      <Text style={words(look, { fontSize: look.fontSize + 6 })}>{sign}</Text>
    </Pressable>
  );
  const [back, forth] = I18nManager.isRTL ? ['›', '‹'] : ['‹', '›'];
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {arrow('month-before', labels.previousMonth, back, !!min && days[0].iso <= min, () => setShown(previousMonth(begin, calendar)))}
        <Pressable testID="years" accessibilityRole="button" accessibilityLabel={`${month}, ${labels.chooseYear}`} accessibilityState={{ expanded: years }} onPress={() => setYears(!years)} style={{ minHeight: 44, flexShrink: 1, justifyContent: 'center', paddingHorizontal: 8 }}>
          <Text accessibilityLiveRegion="polite" style={bold(look, { color: look.colors.primaryText, fontSize: look.fontSize })}>{month}</Text>
        </Pressable>
        {arrow('month-after', labels.nextMonth, forth, !!max && days[days.length - 1].iso >= max, () => setShown(nextMonth(begin, calendar)))}
      </View>
      {list ? (
        <Column
          look={look}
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
          {weekdays.map(([short, long]) => <View key={long} style={cell}><Text accessibilityLabel={long} numberOfLines={1} maxFontSizeMultiplier={1.3} style={small(look)}>{short}</Text></View>)}
          {Array.from({ length: (dateOf(begin).getDay() - start + 7) % 7 }, (_, index) => <View key={`blank ${index}`} style={cell} />)}
          {days.map(({ iso, text, name }) => {
            const on = iso === value;
            const off = (!!min && iso < min) || (!!max && iso > max);
            return (
              <Pressable key={iso} testID={`day-${iso}`} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: on, disabled: off }} disabled={off} onPress={() => onChange(iso)} style={() => cell}>
                <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: iso === toISO(now) ? look.colors.primaryText : 'transparent', backgroundColor: on ? look.colors.primary : 'transparent', opacity: off ? 0.35 : 1 }}>
                  <Text maxFontSizeMultiplier={1.5} style={words(look, on ? { color: look.colors.onPrimary } : undefined)}>{text}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

export function DateInput(part: Part) {
  const { state, form } = part;
  const { field, id } = state;
  const { open, show, close } = useSheet(part);
  if (field.type !== 'date') return null;
  const value = state.value as string | undefined;
  const set = (next: string | undefined) => { form.engine.set(id, next); close(); };
  const [min, max] = [field.min, field.max].map((bound) => bound && dayFor(bound, form.today()));
  return (
    <>
      <Trigger {...part} open={open} onPress={show} placeholder={field.placeholder} text={value ? form.writeDay(value) : ''} />
      <Sheet form={form} title={nameOf(state)} open={open} onClose={close}>
        {open ? <Calendar {...{ value, min, max, form }} onChange={set} /> : null}
        {value && !state.required ? <Button look={form.look} testID="sheet-clear" label={form.labels.clear} onPress={() => set(undefined)} /> : null}
      </Sheet>
    </>
  );
}

const LINES = 5 * 48;

export function TimeInput(part: Part) {
  const { state, form } = part;
  const { field, id } = state;
  const { look, labels, locale } = form;
  const { open, show, close } = useSheet(part);
  const [at, setAt] = useState<[number, number]>([0, 0]);
  const value = state.value as string | undefined;
  const time = parseTime(value);
  const own = time?.[1];
  const { min, max, step = 5, placeholder } = field.type === 'time' ? field : ({} as { min?: string; max?: string; step?: number; placeholder?: string });
  const minutes = useMemo(() => {
    const all = Array.from({ length: Math.ceil(60 / step) }, (_, index) => index * step);
    // A value between two steps can be kept.
    return own !== undefined && !all.includes(own) ? [...all, own].sort((a, b) => a - b) : all;
  }, [step, own]);
  const free = (hour: number, minute: number) => { const one = toTime(hour, minute); return (!min || one >= min) && (!max || one <= max); };
  const possible = (hour: number) => minutes.filter((minute) => free(hour, minute));
  const choose = (hour: number, minute: number) => { const there = possible(hour); setAt([hour, there.includes(minute) ? minute : there[0] ?? minute]); };
  const begin = () => {
    const now = new Date();
    const [hour, minute] = time ?? [now.getHours(), Math.floor(now.getMinutes() / step) * step];
    const hours = Array.from({ length: 24 }, (_, index) => index).filter((index) => possible(index).length);
    choose(hours.includes(hour) ? hour : hours[0] ?? hour, minute);
    show();
  };
  const set = (next: string | undefined) => { form.engine.set(id, next); close(); };
  return (
    <>
      <Trigger {...part} open={open} onPress={begin} placeholder={placeholder} text={value ? form.writeTime(value) : ''} />
      <Sheet form={form} title={nameOf(state)} open={open} onClose={close}>
        {/* A time is written from left to right in Arabic and Hebrew too. */}
        <View style={{ flexDirection: I18nManager.isRTL ? 'row-reverse' : 'row', gap: 16 }}>
          <Column look={look} label={labels.hour} height={LINES} value={at[0]} onChange={(hour) => choose(hour, at[1])} items={Array.from({ length: 24 }, (_, hour) => ({ value: hour, label: format(dateOf({ year: 2023, month: 1, day: 1 }, hour), locale, { hour: 'numeric' }), disabled: !possible(hour).length }))} />
          <Column look={look} label={labels.minute} height={LINES} value={at[1]} onChange={(minute) => choose(at[0], minute)} items={minutes.map((minute) => ({ value: minute, label: digits(minute, locale, 2), disabled: !free(at[0], minute) }))} />
        </View>
        <Button look={look} main testID="sheet-done" label={labels.done} disabled={!free(...at)} onPress={() => set(toTime(...at))} />
        {value && !state.required ? <Button look={look} testID="sheet-clear" label={labels.clear} onPress={() => set(undefined)} /> : null}
      </Sheet>
    </>
  );
}
