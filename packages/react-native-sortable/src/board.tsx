import { useMemo, useRef, useState, type ReactElement, type ReactNode, type Ref } from 'react';
import { View, type ScrollView, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { Engine, type Answer, type GroupProps, type SortableMove } from './engine';
import { EngineContext, Provide, WithinContext } from './group';
import { List, SortableList, type SortableItemInfo } from './list';

export interface SortableColumn<T> {
  id: string;
  /** What a screen reader calls it. */
  title?: string;
  items: readonly T[];
}

export interface SortableBoardProps<T, C extends SortableColumn<T>> extends Omit<GroupProps, 'onMove'> {
  /** `C & …` lets TypeScript read the type of the items from the columns. */
  columns: readonly (C & SortableColumn<T>)[];
  keyExtractor: (item: T, index: number) => string;
  renderItem: (info: SortableItemInfo<T> & { column: C }) => ReactElement | null;
  /** With new columns, of which only those that changed are new objects. */
  onChange: (columns: C[], move: SortableMove<T>) => Answer;
  /** With the columns in another order. Without it they stay where they are. A `SortableHandle` in the header moves a column. */
  onColumnMove?: (columns: C[], move: SortableMove<C>) => Answer;
  canDragColumn?: (column: C) => boolean;
  /** The column stays at its place, whatever is moved around it. */
  isColumnFixed?: (column: C) => boolean;
  renderColumnHeader?: (column: C) => ReactNode;
  renderColumnFooter?: (column: C) => ReactNode;
  /** In a column without items. */
  renderEmpty?: (column: C) => ReactNode;
  canDrag?: (item: T) => boolean;
  /** It stays at its place in its column. */
  isFixed?: (item: T) => boolean;
  canDrop?: (move: SortableMove<T>) => boolean;
  getLabel?: (item: T) => string;
  /** Keys of the items that are selected, in any column. Dragging one of them brings the others. */
  selected?: readonly string[] | ReadonlySet<string>;
  activation?: 'longPress' | 'handle';
  delay?: number;
  /** Default 280. */
  columnWidth?: number;
  /** Between columns. Default 12. */
  columnGap?: number;
  /** Between items. Default 8. */
  gap?: number;
  columnStyle?: StyleProp<ViewStyle>;
  /** After the last column, such as a button that adds one. */
  footer?: ReactNode;
  /** Beside the columns, such as a drop area under them. */
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  heldStyle?: StyleProp<ViewStyle>;
  /** Drawn over what is held if several items are moved, in place of a badge with their number. */
  renderCount?: (count: number) => ReactNode;
  /** Of the scroller around the columns. */
  scrollProps?: Omit<ScrollViewProps, 'horizontal' | 'scrollEnabled'>;
  /** The scroller around the columns, to scroll it yourself. */
  scrollRef?: Ref<ScrollView>;
}

const idOf = (column: { id: string }): string => column.id;
const titleOf = (column: { id: string; title?: string }): string => column.title ?? column.id;

/** Columns side by side, whose items can be dragged within and between them. */
export function SortableBoard<T, C extends SortableColumn<T> = SortableColumn<T>>(props: SortableBoardProps<T, C>) {
  const { columns, onChange, onColumnMove, canDragColumn, isColumnFixed, footer, style, heldStyle, renderCount, columnWidth = 280, columnGap = 12, scrollProps = {}, scrollRef, children, onDragStart, onDragMove, onDragEnd, labels } = props;
  // Two engines: this one is for the items, and the list of the columns has its own.
  const [cards] = useState(() => new Engine());
  const onMove = (move: SortableMove<T>, lists: Record<string, T[]>) =>
    onChange(columns.map((column) => (Object.prototype.hasOwnProperty.call(lists, column.id) ? { ...column, items: lists[column.id] } : column)), move);
  const drawColumn = ({ item: column, held }: SortableItemInfo<C>) => {
    const drawn = <Column column={column} props={props} width={columnWidth} from={held ? cards.lists.get(column.id)?.scroll : undefined} />;
    return held ? (
      // A picture of it, whose lists nothing can be dropped on.
      <EngineContext.Provider value={null}>
        <Provide props={{}} style={{ flex: 1 }}>
          {drawn}
        </Provide>
      </EngineContext.Provider>
    ) : (
      <EngineContext.Provider value={cards}>
        <WithinContext.Provider value>{drawn}</WithinContext.Provider>
      </EngineContext.Provider>
    );
  };
  return (
    <Provide engine={cards} props={{ onMove, onDragStart, onDragMove, onDragEnd, labels }} style={[{ flex: 1 }, style]} heldStyle={heldStyle} renderCount={renderCount}>
      <Provide props={{ labels }} inLine style={{ flex: 1 }} heldStyle={heldStyle}>
        <List<C>
          showsHorizontalScrollIndicator={false}
          {...scrollProps}
          cards={cards}
          scrollRef={scrollRef}
          horizontal
          activation="handle"
          data={columns}
          keyExtractor={idOf}
          getLabel={titleOf}
          renderItem={drawColumn}
          canDrag={(column) => !!onColumnMove && canDragColumn?.(column) !== false}
          isFixed={isColumnFixed}
          onChange={(next, move) => onColumnMove?.(next, move)}
          gap={columnGap}
          footer={footer}
          style={[{ flex: 1 }, scrollProps.style]}
          contentContainerStyle={[{ minHeight: '100%' }, scrollProps.contentContainerStyle]}
        />
      </Provide>
      {children}
    </Provide>
  );
}

/** The same column as before, if only its items are others. */
function useAbout<C extends SortableColumn<any>>(column: C): C {
  const last = useRef(column);
  const now = column as Record<string, unknown>;
  const before = last.current as Record<string, unknown>;
  const names = new Set([...Object.keys(now), ...Object.keys(before)]);
  names.delete('items');
  if (Array.from(names).some((name) => now[name] !== before[name])) last.current = column;
  return last.current;
}

function Column<T, C extends SortableColumn<T>>({ column, props, width, from }: { column: C; props: SortableBoardProps<T, C>; width: number; from?: number }) {
  const { renderItem, renderColumnHeader, renderColumnFooter, renderEmpty, columnStyle, keyExtractor, canDrag, isFixed, canDrop, getLabel, selected, activation, delay, gap = 8 } = props;
  const area = useRef<View | null>(null);
  // Only a change of the column itself draws its items again.
  const latest = useRef(column);
  latest.current = column;
  const about = useAbout(column);
  const draw = useMemo(() => (info: SortableItemInfo<T>) => renderItem({ ...info, column: latest.current }), [renderItem, about]);
  return (
    <View ref={area} collapsable={false} style={[{ flex: 1, width }, columnStyle]}>
      {renderColumnHeader?.(column)}
      <SortableList
        id={column.id}
        title={column.title}
        data={column.items}
        keyExtractor={keyExtractor}
        renderItem={draw}
        canDrag={canDrag}
        isFixed={isFixed}
        canDrop={canDrop}
        getLabel={getLabel}
        selected={selected}
        activation={activation}
        delay={delay}
        gap={gap}
        areaRef={area}
        nestedScrollEnabled
        contentOffset={from ? { x: 0, y: from } : undefined}
        empty={renderEmpty?.(column)}
        style={{ flex: 1 }}
      />
      {renderColumnFooter?.(column)}
    </View>
  );
}
