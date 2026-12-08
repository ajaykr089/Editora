// Server-safe (no hooks, no DOM): turns a value or a per-breakpoint object into the attribute
// string the layout elements read: `6`, or `{"initial":12,"md":6}` as JSON.

export type Breakpoint = 'initial' | 'sm' | 'md' | 'lg' | 'xl';
export type Responsive<T> = T | Partial<Record<Breakpoint, T>>;

export function responsiveAttr<T>(value: Responsive<T> | undefined, format: (item: T) => string = String): string | undefined {
  if (value == null || (value as unknown) === false) return undefined;
  if (typeof value !== 'object') return format(value as T);
  const out: Partial<Record<Breakpoint, string>> = {};
  for (const [bp, item] of Object.entries(value as Record<string, T | undefined>)) {
    if (item != null) out[bp as Breakpoint] = format(item);
  }
  return Object.keys(out).length ? JSON.stringify(out) : undefined;
}

/** A gap: a number is pixels, a string is a space token or a CSS length. */
export function gapValue(value: string | number): string {
  return typeof value === 'number' ? `${value}px` : value;
}
