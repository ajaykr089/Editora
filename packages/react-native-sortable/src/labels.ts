/** What a screen reader says. `{item}`, `{position}`, `{count}` and `{list}` are filled in. */
export interface SortableLabels {
  /** For an item without `getLabel`. */
  item: string;
  /** For several items that are moved together. */
  several: string;
  /** Of a handle. */
  reorder: string;
  hint: string;
  position: string;
  up: string;
  down: string;
  left: string;
  right: string;
  to: string;
  lifted: string;
  moved: string;
  movedTo: string;
  back: string;
  refused: string;
}

export const LABELS: SortableLabels = {
  item: 'Item',
  several: '{count} items',
  reorder: 'Move {item}',
  hint: 'Hold and drag to move it',
  position: '{position} of {count}',
  up: 'Move up',
  down: 'Move down',
  left: 'Move back',
  right: 'Move on',
  to: 'Move to {list}',
  lifted: '{item} lifted, {position} of {count}',
  moved: '{item} moved, {position} of {count}',
  movedTo: '{item} moved to {list}, {position} of {count}',
  back: '{item} is where it was',
  refused: '{item} could not be moved',
};

export const fill = (text: string, values: Record<string, string | number>): string => text.replace(/\{(\w+)\}/g, (all, name: string) => String(values[name] ?? all));
