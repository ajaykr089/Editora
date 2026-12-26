import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactElement, type ReactNode } from 'react';
import { ScrollView, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { Engine, toStart, type Answer, type BoardModel, type GroupProps, type SortableMove } from './engine';
import { Provide, WithinContext } from './group';
import { SortableList, type SortableItemInfo } from './list';

export interface SortableColumn<T> {
  id: string;
  /** What a screen reader calls it. */
  title?: string;
  items: readonly T[];
}

export interface SortableBoardProps<T, C extends SortableColumn<T>> extends Omit<GroupProps, 'onMove'> {
  columns: readonly C[];
  keyExtractor: (item: T, index: number) => string;
  renderItem: (info: SortableItemInfo<T> & { column: C }) => ReactElement | null;
  /** With new columns, of which only those that changed are new objects. */
  onChange: (columns: C[], move: SortableMove<T>) => Answer;
  renderColumnHeader?: (column: C) => ReactNode;
  renderColumnFooter?: (column: C) => ReactNode;
  /** In a column without items. */
  renderEmpty?: (column: C) => ReactNode;
  canDrag?: (item: T) => boolean;
  canDrop?: (move: SortableMove<T>) => boolean;
  getLabel?: (item: T) => string;
  activation?: 'longPress' | 'handle';
  delay?: number;
  /** Default 280. */
  columnWidth?: number;
  /** Between columns. Default 12. */
  columnGap?: number;
  /** Between items. Default 8. */
  gap?: number;
  columnStyle?: StyleProp<ViewStyle>;
  /** Beside the columns, such as a drop area under them. */
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  heldStyle?: StyleProp<ViewStyle>;
  /** Of the scroller around the columns. */
  scrollProps?: Omit<ScrollViewProps, 'horizontal' | 'scrollEnabled'>;
}

/** Columns side by side, whose items can be dragged within and between them. */
export function SortableBoard<T, C extends SortableColumn<T> = SortableColumn<T>>(props: SortableBoardProps<T, C>) {
  const { columns, onChange, style, heldStyle, columnWidth = 280, columnGap = 12, scrollProps = {}, children, onDragStart, onDragMove, onDragEnd, labels } = props;
  const [engine] = useState(() => new Engine());
  const board = useRef<BoardModel>({ scrollView: null, scroll: 0, viewport: 0, content: 0, start: 0, frame: null });
  useLayoutEffect(() => {
    engine.board = board.current;
  }, [engine]);
  const locked = useSyncExternalStore(engine.subscribe, () => engine.locked, () => false);
  const onMove = (move: SortableMove<T>) => {
    const next = columns.map((column) => {
      const { from, to } = move;
      if (column.id !== from.list && column.id !== to.list) return column;
      const items = column.items.filter((_item, index) => column.id !== from.list || index !== from.index);
      if (column.id === to.list) items.splice(to.index, 0, move.item);
      return { ...column, items };
    });
    return onChange(next, move);
  };
  return (
    <Provide engine={engine} props={{ onMove, onDragStart, onDragMove, onDragEnd, labels }} style={[{ flex: 1 }, style]} heldStyle={heldStyle}>
      <ScrollView
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        {...scrollProps}
        ref={useCallback((view: ScrollView | null) => void (board.current.scrollView = view), [])}
        horizontal
        scrollEnabled={!locked}
        style={[{ flex: 1 }, scrollProps.style]}
        contentContainerStyle={[{ minHeight: '100%' }, scrollProps.contentContainerStyle]}
        onLayout={(event: any) => {
          board.current.viewport = event.nativeEvent.layout.width;
          scrollProps.onLayout?.(event);
        }}
        onContentSizeChange={(width: number, height: number) => {
          if (!board.current.content && !scrollProps.contentOffset) toStart(board.current.scrollView, width);
          board.current.content = width;
          scrollProps.onContentSizeChange?.(width, height);
        }}
        onScroll={(event: any) => {
          if (!engine.isBusy) board.current.scroll = event.nativeEvent.contentOffset.x;
          scrollProps.onScroll?.(event);
        }}
      >
        <WithinContext.Provider value>
        {columns.map((column, index) => (
          <Column key={column.id} column={column} props={props as SortableBoardProps<any, any>} style={{ width: columnWidth, marginEnd: index < columns.length - 1 ? columnGap : 0 }} />
        ))}
        </WithinContext.Provider>
      </ScrollView>
      {children}
    </Provide>
  );
}

function Column<T, C extends SortableColumn<T>>({ column, props, style }: { column: C; props: SortableBoardProps<T, C>; style: ViewStyle }) {
  const { renderItem, renderColumnHeader, renderColumnFooter, renderEmpty, columnStyle, keyExtractor, canDrag, canDrop, getLabel, activation, delay, gap = 8 } = props;
  const area = useRef<View | null>(null);
  // Only a change of the column itself draws its items again.
  const latest = useRef(column);
  latest.current = column;
  const { items: _items, ...rest } = column;
  const about = JSON.stringify(rest);
  const draw = useMemo(() => (info: SortableItemInfo<T>) => renderItem({ ...info, column: latest.current }), [renderItem, about]);
  return (
    <View ref={area} collapsable={false} style={[style, columnStyle]}>
      {renderColumnHeader?.(column)}
      <SortableList
        id={column.id}
        title={column.title}
        data={column.items}
        keyExtractor={keyExtractor}
        renderItem={draw}
        canDrag={canDrag}
        canDrop={canDrop}
        getLabel={getLabel}
        activation={activation}
        delay={delay}
        gap={gap}
        areaRef={area}
        nestedScrollEnabled
        empty={renderEmpty?.(column)}
        style={{ flex: 1 }}
      />
      {renderColumnFooter?.(column)}
    </View>
  );
}
