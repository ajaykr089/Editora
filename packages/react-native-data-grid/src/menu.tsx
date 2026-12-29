import { useState } from 'react';
import { I18nManager, Platform, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { CheckBox } from './cells';
import { isActive, optionsOf } from './data';
import { fill } from './labels';
import { Arrow, Chevron, Columns, Cross, Lens, Turn } from './marks';
import { begin, Button, Choice, Input, Sheet, sheet } from './sheet';
import type { Look } from './theme';
import type { ColumnFilter, Pin } from './types';
import type { DataGridState, GridColumn } from './useDataGrid';
import { dayText, isDay, readNumber } from './values';

/** The id `''` is the list of columns. */
export type Page = { id: string; back: boolean } | null;

interface Shared<Row> {
  grid: DataGridState<Row>;
  look: Look;
}

const Heading = ({ look: { colors, bold }, children }: { look: Look; children: string }) => <Text accessibilityRole="header" style={[styles.heading, { color: colors.mutedText, ...bold }]}>{children}</Text>;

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
      {grid.can.group && source.groupable !== false && (
        <Choice look={look} role="checkbox" label={labels.groupBy} on={grid.groupBy.includes(id)} onPress={() => { grid.setGroupBy(grid.groupBy.includes(id) ? grid.groupBy.filter((each) => each !== id) : [...grid.groupBy, id]); done(); }} />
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

function Views<Row>({ grid, look, done }: Shared<Row> & { done: () => void }) {
  const { labels, views, currentView } = grid;
  const { colors, radius } = look;
  const [name, setName] = useState('');
  const save = () => {
    if (!name.trim()) return;
    grid.saveView(name);
    setName('');
  };
  return (
    <>
      <Heading look={look}>{labels.views}</Heading>
      {views.map((view) => (
        <View key={view.name} style={styles.row}>
          <View style={styles.grow}><Choice look={look} role="radio" label={view.name} on={view.name === currentView} onPress={() => { grid.setView(view); done(); }} /></View>
          <Pressable onPress={() => grid.removeView(view.name)} accessibilityRole="button" accessibilityLabel={fill(labels.removeView, { view: view.name })} style={({ pressed }) => [styles.icon, { borderRadius: radius, backgroundColor: pressed ? colors.fill : undefined }]}>
            <Cross color={colors.mutedText} size={14} />
          </Pressable>
        </View>
      ))}
      <Input look={look} label={labels.viewName} value={name} onChange={setName} onSubmitEditing={save} />
      <Button look={look} label={labels.saveView} disabled={!name.trim()} onPress={save} />
    </>
  );
}

function ListPage<Row>({ grid, look, open, done }: Shared<Row> & { open: (id: string) => void; done: () => void }) {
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
      {(grid.groups.length > 0 || grid.tree) && (
        <View style={styles.pair}>
          <View style={styles.grow}><Button look={look} label={labels.openAll} onPress={() => { grid.expandAll(true); done(); }} /></View>
          <View style={styles.grow}><Button look={look} label={labels.closeAll} onPress={() => { grid.expandAll(false); done(); }} /></View>
        </View>
      )}
      {grid.can.views && <Views grid={grid} look={look} done={done} />}
    </>
  );
}

export function Menu<Row>({ grid, look, page, setPage, bottomInset, testID }: Shared<Row> & { page: Page; setPage: (page: Page) => void; bottomInset: number; testID?: string }) {
  const column = page?.id ? grid.allColumns.find(({ id }) => id === page.id) : undefined;
  const close = () => setPage(null);
  const body = column ? <ColumnPage key={column.id} grid={grid} look={look} column={column} done={close} /> : <ListPage grid={grid} look={look} open={(id) => setPage({ id, back: true })} done={close} />;
  return (
    <Sheet
      look={look}
      labels={grid.labels}
      page={page && { title: column ? column.title : grid.labels.columns, body, back: column && page.back ? () => setPage({ id: '', back: false }) : undefined }}
      onClose={close}
      bottomInset={bottomInset}
      testID={testID && `${testID}-menu`}
    />
  );
}

export function Toolbar<Row>({ grid, look, menu, openMenu, testID }: Shared<Row> & { menu: boolean; openMenu: () => void; testID?: string }) {
  const { labels, activeFilters, cells } = grid;
  const { colors, radius } = look;
  if (!grid.can.search && !menu && !cells.editable) return null;
  const back = (label: string, can: boolean, run: () => void, right = false) => (
    <Pressable onPress={run} disabled={!can} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !can }} style={({ pressed }) => [styles.icon, { borderRadius: radius, opacity: can ? 1 : 0.35, backgroundColor: pressed ? colors.fill : undefined }]}>
      <Turn color={colors.text} right={right !== I18nManager.isRTL} />
    </Pressable>
  );
  return (
    <View style={[styles.toolbar, { backgroundColor: colors.background }]}>
      {grid.can.search ? (
        <View style={[styles.search, { borderRadius: radius, backgroundColor: colors.surface, borderColor: colors.fieldBorder }]}>
          <Lens color={colors.mutedText} />
          <TextInput
            value={grid.search}
            onChangeText={grid.setSearch}
            placeholder={labels.search}
            keyboardAppearance={look.dark ? 'dark' : 'light'}
            placeholderTextColor={colors.mutedText}
            selectionColor={colors.primaryText}
            cursorColor={colors.primaryText}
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
      {cells.editable && <View style={styles.row}>{back(labels.undo, cells.canUndo, cells.undo)}{back(labels.redo, cells.canRedo, cells.redo, true)}</View>}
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
  ...sheet,
  heading: { fontSize: 13, paddingTop: 10, paddingHorizontal: 2 },
  stack: { gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8 },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 46, borderWidth: 1, paddingStart: 12, gap: 8 },
  searchText: { flex: 1, minHeight: 42, fontSize: 16, paddingVertical: 6 },
  badge: { position: 'absolute', top: 3, end: 3, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
});
