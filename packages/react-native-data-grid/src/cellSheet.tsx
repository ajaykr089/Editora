import { useMemo, useRef, useState } from 'react';
import { I18nManager, Pressable, StyleSheet, Text, View } from 'react-native';
import { optionsOf, rawOf } from './data';
import { fill } from './labels';
import { Chevron } from './marks';
import { Button, Choice, Input, Sheet, sheet } from './sheet';
import type { Look } from './theme';
import type { DataGridState, GridColumn } from './useDataGrid';
import { dayText, isDay, isEmpty, plainText, readDay, refusal } from './values';

/** Countries where a week begins on Sunday or Saturday. Everywhere else it is Monday. */
const SUNDAY = /-(US|CA|MX|BR|CO|PE|VE|AR|CL|GT|HN|NI|SV|DO|PA|PR|JP|KR|TW|HK|IN|PK|BD|NP|IL|PH|SG|TH|ZA|KE|ZW|SA|YE)\b/i;
const SATURDAY = /-(EG|AE|DZ|IQ|IR|JO|KW|LY|OM|QA|SD|SY|AF|BH|DJ)\b/i;
export function weekStartOf(locale?: string): number {
  const tag = locale ?? new Intl.DateTimeFormat().resolvedOptions().locale;
  return SUNDAY.test(tag) || /^(en|ja|ko|he|hi)$/i.test(tag) ? 0 : SATURDAY.test(tag) || /^(ar|fa)$/i.test(tag) ? 6 : 1;
}

/** A month of days. In the calendar the fields use, which is the one the values are kept in. */
function Month({ look, value, onPick, locale, labels }: { look: Look; value: string; onPick: (day: string) => void; locale?: string; labels: { previousMonth: string; nextMonth: string } }) {
  const { colors } = look;
  const today = dayText(new Date());
  const [first, setFirst] = useState(() => { const [year, month] = (value || today).split('-').map(Number); return new Date(year, month - 1, 1, 12); });
  // A day that is typed brings its month.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if (value) { const [year, month] = value.split('-').map(Number); setFirst(new Date(year, month - 1, 1, 12)); }
  }
  const words = useMemo(() => {
    // As an option the calendar is ignored on some phones.
    const tag = (locale ?? new Intl.DateTimeFormat().resolvedOptions().locale).replace(/-u-.*$/, '');
    const plain = `${tag}-u-ca-gregory`;
    return { month: new Intl.DateTimeFormat(plain, { month: 'long', year: 'numeric' }), week: new Intl.DateTimeFormat(plain, { weekday: 'short' }), day: new Intl.DateTimeFormat(plain, { dateStyle: 'full' } as Intl.DateTimeFormatOptions), number: new Intl.NumberFormat(tag, { useGrouping: false }) };
  }, [locale]);
  const start = weekStartOf(locale);
  const turn = (by: number) => setFirst(new Date(first.getFullYear(), first.getMonth() + by, 1, 12));
  const lead = (first.getDay() - start + 7) % 7;
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((lead + count) / 7) * 7 }, (_, index) => (index < lead || index >= lead + count ? 0 : index - lead + 1));
  const rtl = I18nManager.isRTL;
  const arrow = (label: string, by: number, left: boolean) => <Pressable onPress={() => turn(by)} accessibilityRole="button" accessibilityLabel={label} style={sheet.icon}><Chevron color={colors.text} left={left} /></Pressable>;
  return (
    <View>
      <View style={sheet.row}>
        {arrow(labels.previousMonth, -1, !rtl)}
        <Text accessibilityLiveRegion="polite" style={[sheet.words, sheet.grow, { textAlign: 'center', color: colors.text, ...look.bold }]}>{words.month.format(first)}</Text>
        {arrow(labels.nextMonth, 1, rtl)}
      </View>
      <View style={styles.week} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {/* 2 January 2028 is a Sunday. */}
        {Array.from({ length: 7 }, (_, index) => <Text key={index} numberOfLines={1} maxFontSizeMultiplier={1.4} style={[styles.day, styles.name, { color: colors.mutedText, ...look.font }]}>{words.week.format(new Date(2028, 0, 2 + start + index, 12))}</Text>)}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, week) => (
        <View key={week} style={styles.week}>
          {cells.slice(week * 7, week * 7 + 7).map((day, index) => {
            if (!day) return <View key={index} style={styles.day} />;
            const date = new Date(first.getFullYear(), first.getMonth(), day, 12);
            const text = dayText(date);
            const on = text === value;
            return (
              <Pressable key={index} onPress={() => onPick(text)} accessibilityRole="button" accessibilityLabel={words.day.format(date)} accessibilityState={{ selected: on }} style={({ pressed }) => [styles.day, { borderRadius: 22, borderWidth: text === today ? 1 : 0, borderColor: colors.fieldBorder, backgroundColor: on ? colors.primary : pressed ? colors.fill : undefined }]}>
                <Text maxFontSizeMultiplier={1.4} style={{ fontSize: 16, color: on ? colors.onPrimary : colors.text, ...look.font }}>{words.number.format(day)}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function DayPage<Row>({ grid, look, column, row }: { grid: DataGridState<Row>; look: Look; column: GridColumn<Row>; row: Row }) {
  const { labels, locale, cells } = grid;
  const [text, setText] = useState(() => plainText(column.source, row, locale));
  const [checked, setChecked] = useState(false);
  const day = readDay(text, locale);
  const wrong = day === null ? labels.invalidDate : day === undefined ? refusal(column.source, row, null, labels) : undefined;
  const save = () => (wrong ? setChecked(true) : cells.choose(day ?? null));
  return (
    <>
      <Input look={look} label={labels.date} value={text} onChange={setText} placeholder={labels.datePattern} keyboardType="numbers-and-punctuation" error={checked ? wrong : undefined} onSubmitEditing={save} />
      <Month look={look} value={day && isDay(day) ? day : ''} onPick={setText} locale={locale} labels={labels} />
      <View style={sheet.pair}>
        {!column.source.required && <View style={sheet.grow}><Button look={look} label={labels.clear} disabled={!text} onPress={() => cells.choose(null)} /></View>}
        <View style={sheet.grow}><Button look={look} label={labels.apply} strong onPress={save} /></View>
      </View>
    </>
  );
}

/** What can be done with the selected cells, the choices of a cell, and the days. */
export function CellSheet<Row>({ grid, look, menu, setMenu, bottomInset, testID }: { grid: DataGridState<Row>; look: Look; menu: boolean; setMenu: (open: boolean) => void; bottomInset: number; testID?: string }) {
  const { cells, labels, columns } = grid;
  const { editing, range, active } = cells;
  // Not before the window is gone: a field that gets the focus under it gets no keyboard.
  const next = useRef<(() => void) | undefined>();
  const then = (run: () => void) => {
    next.current = run;
    setMenu(false);
  };
  const action = (label: string, run: () => void) => <Choice key={label} look={look} role="button" label={label} onPress={() => then(run)} />;
  let page = null;
  if (editing && editing.kind !== 'text') {
    const column = columns.find(({ id }) => id === editing.column);
    const row = grid.rowAt(editing.row);
    if (column && row !== undefined) {
      const { source } = column;
      const value = rawOf(source, row);
      page = {
        title: column.title,
        body: editing.kind === 'day' ? <DayPage key={editing.turn} grid={grid} look={look} column={column} row={row} /> : (
          <View accessibilityRole="radiogroup">
            {!source.required && <Choice look={look} role="radio" label={labels.noValue} on={isEmpty(value)} onPress={() => cells.choose(null)} />}
            {optionsOf(source).map((option) => <Choice key={String(option.value)} look={look} role="radio" label={option.label} on={option.value === value} onPress={() => cells.choose(option.value)} />)}
          </View>
        ),
      };
    }
  } else if (menu && range && active) {
    const one = range.top === range.bottom && range.left === range.right;
    const title = one ? columns[range.left].title : fill(labels.cellsSelected, { rows: range.bottom - range.top + 1, columns: range.right - range.left + 1 });
    page = {
      title,
      body: (
        <View>
          {one && cells.canEdit(active.row, active.column) && action(labels.edit, () => cells.edit())}
          {action(labels.copy, () => void cells.copy())}
          {cells.editable && <>
            {action(labels.cut, () => void cells.cut())}
            {action(labels.paste, () => void cells.paste())}
            {action(labels.clearCells, cells.clear)}
            {range.bottom > range.top && action(labels.fillDown, () => cells.fill('down'))}
            {range.right > range.left && action(labels.fillAcross, () => cells.fill('across'))}
          </>}
          {action(labels.wholeRow, cells.selectRow)}
          {!grid.remote && action(labels.wholeColumn, cells.selectColumn)}
        </View>
      ),
    };
  }
  return (
    <Sheet
      look={look}
      labels={labels}
      page={page}
      bottomInset={bottomInset}
      testID={testID && `${testID}-cell`}
      onClose={() => {
        setMenu(false);
        if (editing) cells.cancel();
      }}
      onGone={() => {
        const run = next.current;
        next.current = undefined;
        run?.();
      }}
    />
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { flex: 1, maxWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  name: { minHeight: 0, fontSize: 13, textAlign: 'center', paddingVertical: 6 },
});
