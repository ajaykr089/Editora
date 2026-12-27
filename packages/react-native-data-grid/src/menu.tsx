import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, I18nManager, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { CheckBox } from './cells';
import { isActive, optionsOf, timeOf } from './data';
import { fill } from './labels';
import { Arrow, Chevron, Columns, Cross, Lens, Tick } from './marks';
import type { Look } from './theme';
import type { ColumnFilter, Pin } from './types';
import type { DataGridState, GridColumn } from './useDataGrid';

/** The id `''` is the list of columns. */
export type Page = { id: string; back: boolean } | null;

interface Shared<Row> {
  grid: DataGridState<Row>;
  look: Look;
}

function Button({ look: { colors, radius, bold }, label, onPress, strong, disabled, icon }: { look: Look; label: string; onPress: () => void; strong?: boolean; disabled?: boolean; icon?: ReactNode }) {
  const color = strong ? colors.onPrimary : colors.primaryText;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [styles.button, { borderRadius: radius, backgroundColor: strong ? colors.primary : colors.fill, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 }]}
    >
      {icon}
      <Text style={[styles.words, { color, ...bold, flexShrink: 1, textAlign: 'center' }]}>{label}</Text>
    </Pressable>
  );
}

/** One of several, or on and off. */
function Choice({ look, label, on, onPress, role, icon }: { look: Look; label: string; on: boolean; onPress: () => void; role: 'radio' | 'checkbox'; icon?: ReactNode }) {
  const { colors } = look;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.line, { backgroundColor: pressed ? colors.fill : undefined, borderRadius: look.radius }]}
    >
      {role === 'checkbox' && <CheckBox look={look} on={on} />}
      {icon}
      <Text style={[styles.words, styles.grow, { color: colors.text, ...look.font }]}>{label}</Text>
      {role === 'radio' && on && <Tick color={colors.primaryText} />}
    </Pressable>
  );
}

/** Fields begin where the language does, whatever is typed first. */
const begin = () => ({ textAlign: I18nManager.isRTL ? 'right' : 'left' });

const Heading = ({ look: { colors, bold }, children }: { look: Look; children: string }) => <Text accessibilityRole="header" style={[styles.heading, { color: colors.mutedText, ...bold }]}>{children}</Text>;

function Input({ look: { colors, radius, font }, wide, label, value, onChange, error, ...rest }: { look: Look; /** Shares its line with others. */ wide?: boolean; label: string; value: string; onChange: (text: string) => void; error?: string; placeholder?: string; keyboardType?: string; onSubmitEditing?: () => void }) {
  return (
    <View style={[styles.input, wide && { flexBasis: 0 }]}>
      <Text style={{ color: colors.mutedText, fontSize: 13, ...font }}>{label}</Text>
      <TextInput
        {...rest}
        value={value}
        onChangeText={onChange}
        accessibilityLabel={error ? `${label}, ${error}` : label}
        placeholderTextColor={colors.mutedText}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="done"
        style={[styles.field, begin(), { color: colors.text, borderColor: error ? colors.dangerText : colors.fieldBorder, borderRadius: radius, backgroundColor: colors.background, ...font }]}
      />
      {error && <Text accessibilityLiveRegion="polite" style={{ color: colors.dangerText, fontSize: 13, ...font }}>{error}</Text>}
    </View>
  );
}

/** "1,5" and "1 200" are numbers too. `undefined`: nothing written, `null`: no number. */
export function readNumber(text: string): number | null | undefined {
  const plain = text.replace(/[\s\u00a0\u202f']/g, '');
  if (!plain) return undefined;
  const comma = plain.lastIndexOf(',');
  const dot = plain.lastIndexOf('.');
  let clean = plain;
  if (comma >= 0 && dot >= 0) clean = comma > dot ? plain.replace(/\./g, '').replace(',', '.') : plain.replace(/,/g, '');
  else if (comma >= 0) clean = plain.indexOf(',') === comma && !/^-?[1-9]\d{0,2},\d{3}$/.test(plain) ? plain.replace(',', '.') : plain.replace(/,/g, '');
  const number = Number(clean);
  return /\d/.test(clean) && Number.isFinite(number) ? number : null;
}

const two = (value: number) => String(value).padStart(2, '0');
export const dayText = (date: Date) => `${String(date.getFullYear()).padStart(4, '0')}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
const isDay = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text) && timeOf(text) !== null;

function Filter<Row>({ grid, look, column, done }: Shared<Row> & { column: GridColumn<Row>; done: () => void }) {
  const { labels } = grid;
  const { type = 'text' } = column.source;
  // Two dates side by side do not fit in large text.
  const large = (useWindowDimensions().fontScale ?? 1) > 1.3;
  const old = grid.filters[column.id];
  const [contains, setContains] = useState(old?.contains ?? '');
  const [min, setMin] = useState(old?.min === undefined ? '' : String(old.min));
  const [max, setMax] = useState(old?.max === undefined ? '' : String(old.max));
  const [is, setIs] = useState<readonly (string | number | boolean)[]>(old?.is ?? []);
  const [checked, setChecked] = useState(false);
  const ranged = type === 'number' || type === 'date';
  const wrong = (text: string) => {
    if (!text.trim()) return undefined;
    if (type === 'date') return isDay(text.trim()) ? undefined : labels.invalidDate;
    return readNumber(text) === null ? labels.invalidNumber : undefined;
  };
  const edge = (text: string) => (!text.trim() ? undefined : type === 'date' ? text.trim() : readNumber(text) ?? undefined);
  const apply = () => {
    if (ranged && (wrong(min) || wrong(max))) return setChecked(true);
    const filter: ColumnFilter = ranged ? { min: edge(min), max: edge(max) } : type === 'text' ? { contains: contains.trim() } : { is };
    grid.setFilter(column.id, Object.fromEntries(Object.entries(filter).filter(([, value]) => value !== undefined)));
    done();
  };
  const choices = type === 'boolean' ? [{ value: true, label: labels.yes }, { value: false, label: labels.no }] : optionsOf(column.source);
  const range = (days: number) => {
    const today = new Date();
    setMin(dayText(new Date(today.getFullYear(), today.getMonth(), today.getDate() - days)));
    setMax(dayText(today));
  };
  const field = (label: string, value: string, set: (text: string) => void) => (
    <Input look={look} wide={!large} label={label} value={value} onChange={set} error={checked ? wrong(value) : undefined} placeholder={type === 'date' ? labels.datePattern : undefined} keyboardType={type === 'date' || Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric'} onSubmitEditing={apply} />
  );
  return (
    <>
      <Heading look={look}>{labels.filter}</Heading>
      {type === 'text' && <Input look={look} label={labels.contains} value={contains} onChange={setContains} onSubmitEditing={apply} />}
      {ranged && <View style={large ? styles.stack : styles.pair}>{field(labels.from, min, setMin)}{field(labels.to, max, setMax)}</View>}
      {type === 'date' && (
        <View style={styles.wrap}>
          <Button look={look} label={labels.today} onPress={() => range(0)} />
          <Button look={look} label={labels.last7Days} onPress={() => range(6)} />
          <Button look={look} label={labels.last30Days} onPress={() => range(29)} />
          <Button look={look} label={labels.thisYear} onPress={() => { setMin(`${new Date().getFullYear()}-01-01`); setMax(`${new Date().getFullYear()}-12-31`); }} />
        </View>
      )}
      {(type === 'select' || type === 'boolean') && choices.map(({ value, label }) => (
        <Choice key={String(value)} look={look} role="checkbox" label={label} on={is.includes(value)} onPress={() => setIs((all) => (all.includes(value) ? all.filter((each) => each !== value) : [...all, value]))} />
      ))}
      <View style={styles.pair}>
        <View style={styles.grow}><Button look={look} label={labels.clear} disabled={!isActive(old) && !contains && !min && !max && !is.length} onPress={() => { grid.setFilter(column.id, undefined); done(); }} /></View>
        <View style={styles.grow}><Button look={look} label={labels.apply} strong onPress={apply} /></View>
      </View>
    </>
  );
}

function ColumnPage<Row>({ grid, look, column, done }: Shared<Row> & { column: GridColumn<Row>; done: () => void }) {
  const { labels, sort } = grid;
  const { id, source } = column;
  const rule = sort.find((each) => each.id === id);
  const others = sort.filter((each) => each.id !== id);
  const color = look.colors.primaryText;
  const sorted = (descending: boolean) => {
    // Its place among several columns stays.
    grid.setSort(rule ? sort.map((each) => (each === rule ? { id, descending } : each)) : [{ id, descending }]);
    done();
  };
  const pin = (to: Pin | undefined, label: string) => <Choice look={look} role="radio" label={label} on={column.pin === to} onPress={() => grid.setPin(id, to)} />;
  const near = grid.columns.filter((each) => each.pin === column.pin);
  const at = near.findIndex((each) => each.id === id);
  const mirror = I18nManager.isRTL;
  const step = Math.max(20, Math.round(column.width * 0.2));
  return (
    <>
      {grid.can.sort && source.sortable !== false && (
        <View accessibilityRole="radiogroup">
          <Choice look={look} role="radio" label={labels.sortAscending} on={!!rule && !rule.descending} onPress={() => sorted(false)} icon={<Arrow color={color} size={16} />} />
          <Choice look={look} role="radio" label={labels.sortDescending} on={!!rule?.descending} onPress={() => sorted(true)} icon={<Arrow color={color} size={16} down />} />
          {!rule && others.length > 0 && <Choice look={look} role="radio" label={labels.sortAlso} on={false} onPress={() => { grid.setSort([...sort, { id }]); done(); }} />}
          {rule && <Choice look={look} role="radio" label={labels.sortNone} on={false} onPress={() => { grid.setSort(others); done(); }} />}
        </View>
      )}
      {grid.can.filter && source.filterable !== false && <Filter grid={grid} look={look} column={column} done={done} />}
      <Heading look={look}>{labels.pin}</Heading>
      <View accessibilityRole="radiogroup">
        {pin(undefined, labels.pinNone)}
        {pin('start', labels.pinStart)}
        {pin('end', labels.pinEnd)}
      </View>
      {!column.hidden && (
        <View style={styles.pair}>
          <View style={styles.grow}><Button look={look} label={labels.moveBack} disabled={at <= 0} onPress={() => grid.moveColumn(id, -1)} icon={<Chevron color={color} left={!mirror} />} /></View>
          <View style={styles.grow}><Button look={look} label={labels.moveOn} disabled={at < 0 || at === near.length - 1} onPress={() => grid.moveColumn(id, 1)} icon={<Chevron color={color} left={mirror} />} /></View>
        </View>
      )}
      {source.resizable !== false && !column.hidden && (
        <View style={styles.pair}>
          <View style={styles.grow}><Button look={look} label={labels.narrower} disabled={column.width <= column.minWidth} onPress={() => grid.setWidth(id, column.width - step)} /></View>
          <View style={styles.grow}><Button look={look} label={labels.wider} disabled={column.width >= column.maxWidth} onPress={() => grid.setWidth(id, column.width + step)} /></View>
        </View>
      )}
      {source.hideable !== false && !column.hidden && <Button look={look} label={labels.hide} disabled={grid.columns.length < 2} onPress={() => { grid.setHidden(id, true); done(); }} />}
    </>
  );
}

function ListPage<Row>({ grid, look, open }: Shared<Row> & { open: (id: string) => void }) {
  const { labels } = grid;
  const { colors } = look;
  return (
    <>
      {grid.allColumns.map((column) => {
        const rule = grid.sort.find(({ id }) => id === column.id);
        const fixed = column.source.hideable === false || (!column.hidden && grid.columns.length < 2);
        return (
          <View key={column.id} style={styles.row}>
            <Pressable
              onPress={() => grid.setHidden(column.id, !column.hidden)}
              disabled={fixed}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: !column.hidden, disabled: fixed }}
              accessibilityLabel={column.title}
              style={({ pressed }) => [styles.line, styles.grow, { borderRadius: look.radius, backgroundColor: pressed ? colors.fill : undefined }]}
            >
              <View style={{ opacity: fixed ? 0.45 : 1 }}><CheckBox look={look} on={!column.hidden} /></View>
              <Text style={[styles.words, styles.grow, { color: colors.text, ...look.font }]}>{column.title}</Text>
              {rule && <Arrow color={colors.primaryText} size={14} down={rule.descending} />}
            </Pressable>
            <Pressable onPress={() => open(column.id)} accessibilityRole="button" accessibilityLabel={fill(labels.columnMenu, { column: column.title })} style={({ pressed }) => [styles.icon, { borderRadius: look.radius, backgroundColor: pressed ? colors.fill : undefined }]}>
              <Chevron color={colors.mutedText} left={I18nManager.isRTL} />
            </Pressable>
          </View>
        );
      })}
      {(grid.activeFilters > 0 || !!grid.search) && <Button look={look} label={labels.clearFilters} onPress={grid.clearFilters} />}
      {Object.keys(grid.layout).length > 0 && <Button look={look} label={labels.resetColumns} onPress={() => grid.setLayout({})} />}
    </>
  );
}

export function Menu<Row>({ grid, look, page, setPage, bottomInset, testID }: Shared<Row> & { page: Page; setPage: (page: Page) => void; bottomInset: number; testID?: string }) {
  const { labels } = grid;
  const { colors } = look;
  const { height } = useWindowDimensions();
  // The last page stays drawn while the window goes away.
  const [kept, setKept] = useState(page);
  if (page && page !== kept) setKept(page);
  const open = !!page;
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  // Not the window's own motion: on Android it can stop halfway.
  const progress = useRef(new Animated.Value(0)).current;
  const still = useRef(false);
  useEffect(() => void AccessibilityInfo.isReduceMotionEnabled?.().then((on) => (still.current = on), () => undefined), []);
  useEffect(() => {
    if (!shown) return undefined;
    const motion = Animated.timing(progress, { toValue: open ? 1 : 0, duration: still.current ? 0 : open ? 220 : 160, easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic), useNativeDriver: true });
    motion.start(({ finished }) => finished && !open && setShown(false));
    return () => motion.stop();
  }, [open, progress, shown]);
  const now = page ?? kept;
  const column = now?.id ? grid.allColumns.find(({ id }) => id === now.id) : undefined;
  const close = () => setPage(null);
  const back = () => setPage(now?.back ? { id: '', back: false } : null);
  return (
    <Modal visible={shown} transparent animationType="none" statusBarTranslucent navigationBarTranslucent supportedOrientations={['portrait', 'landscape']} onRequestClose={back}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay, opacity: progress }]} />
      <KeyboardAvoidingView behavior="padding" style={styles.under}>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={labels.close} style={StyleSheet.absoluteFill} />
        <Animated.View
          testID={testID && `${testID}-menu`}
          accessibilityViewIsModal
          onAccessibilityEscape={back}
          pointerEvents={open ? 'auto' : 'none'}
          style={[styles.sheet, { backgroundColor: colors.raised, maxHeight: height * 0.82, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [height * 0.4, 0] }) }], opacity: progress }]}
        >
          <View style={styles.row}>
            {column && now?.back && (
              <Pressable onPress={back} accessibilityRole="button" accessibilityLabel={labels.back} style={styles.icon}>
                <Chevron color={colors.text} left={!I18nManager.isRTL} />
              </Pressable>
            )}
            <Text accessibilityRole="header" numberOfLines={2} style={[styles.name, { color: colors.text, ...look.bold }]}>{column ? column.title : labels.columns}</Text>
            <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={labels.close} style={styles.icon}>
              <Cross color={colors.mutedText} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: 12 + bottomInset }]}>
            {column ? <ColumnPage key={column.id} grid={grid} look={look} column={column} done={close} /> : <ListPage grid={grid} look={look} open={(id) => setPage({ id, back: true })} />}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Toolbar<Row>({ grid, look, menu, openMenu, testID }: Shared<Row> & { menu: boolean; openMenu: () => void; testID?: string }) {
  const { labels, activeFilters } = grid;
  const { colors, radius } = look;
  if (!grid.can.search && !menu) return null;
  return (
    <View style={[styles.toolbar, { backgroundColor: colors.background }]}>
      {grid.can.search ? (
        <View style={[styles.search, { borderRadius: radius, backgroundColor: colors.surface, borderColor: colors.fieldBorder }]}>
          <Lens color={colors.mutedText} />
          <TextInput
            value={grid.search}
            onChangeText={grid.setSearch}
            placeholder={labels.search}
            placeholderTextColor={colors.mutedText}
            accessibilityLabel={labels.search}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            testID={testID && `${testID}-search`}
            style={[styles.searchText, begin(), { color: colors.text, ...look.font }]}
          />
          {!!grid.search && (
            <Pressable onPress={() => grid.setSearch('')} accessibilityRole="button" accessibilityLabel={labels.clearSearch} style={styles.icon}>
              <Cross color={colors.mutedText} size={14} />
            </Pressable>
          )}
        </View>
      ) : <View style={styles.grow} />}
      {menu && (
        <Pressable
          onPress={() => openMenu()}
          accessibilityRole="button"
          accessibilityLabel={activeFilters ? `${labels.columns}, ${fill(labels.activeFilters, { count: activeFilters })}` : labels.columns}
          style={({ pressed }) => [styles.icon, { minWidth: 46, minHeight: 46, borderRadius: radius, borderWidth: 1, borderColor: colors.fieldBorder, backgroundColor: pressed ? colors.fill : colors.surface }]}
        >
          <Columns color={colors.text} />
          {activeFilters > 0 && (
            <View style={[styles.badge, { backgroundColor: colors.primary }]}>
              <Text allowFontScaling={false} style={{ color: colors.onPrimary, fontSize: 11, ...look.bold }}>{activeFilters}</Text>
            </View>
          )}
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  under: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 520, borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' },
  content: { paddingHorizontal: 12, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center' },
  name: { flex: 1, fontSize: 18, paddingHorizontal: 14, paddingVertical: 12, textAlign: 'auto' },
  heading: { fontSize: 13, paddingTop: 10, paddingHorizontal: 2 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingHorizontal: 8, paddingVertical: 8 },
  words: { fontSize: 16 },
  grow: { flex: 1 },
  stack: { gap: 10 },
  pair: { flexDirection: 'row', gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 100, gap: 4 },
  field: { minHeight: 46, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8, fontSize: 16 },
  button: { minHeight: 46, paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  icon: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8 },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 46, borderWidth: 1, paddingStart: 12, gap: 8 },
  searchText: { flex: 1, minHeight: 42, fontSize: 16, paddingVertical: 6 },
  badge: { position: 'absolute', top: 3, end: 3, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
});
