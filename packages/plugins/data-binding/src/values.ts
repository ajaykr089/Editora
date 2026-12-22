export type DataBindingFormat = 'text' | 'number' | 'currency' | 'date' | 'json';

export interface DataBindingTokenConfig {
  key: string;
  fallback?: string;
  format?: DataBindingFormat;
  currency?: string;
}

export interface DataBindingFormatOptions {
  locale?: string;
  numberFormatOptions?: Intl.NumberFormatOptions;
  dateFormatOptions?: Intl.DateTimeFormatOptions;
}

const TOKEN = '[data-binding="true"]';
export const DEFAULT_DATE_FORMAT: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: '2-digit' };

export function getPathValue(source: unknown, path: string): unknown {
  return path
    .split('.')
    .map((key) => key.trim())
    .filter(Boolean)
    .reduce<unknown>((current, key) => {
      if (current === null || typeof current !== 'object') return undefined;
      return Object.prototype.hasOwnProperty.call(current, key) ? (current as Record<string, unknown>)[key] : undefined;
    }, source);
}

/** "2024-12-22" is a day, not the midnight in London that JavaScript makes of it: in America that was the 21st. */
const dateOf = (value: unknown): Date => {
  if (value instanceof Date) return value;
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value).trim());
  return day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(typeof value === 'number' ? value : String(value));
};

export function formatValue(value: unknown, config: DataBindingTokenConfig, options: DataBindingFormatOptions = {}): string {
  const fallback = config.fallback || '';
  if (value === null || value === undefined || value === '') return fallback;
  const text = typeof value === 'object' && !(value instanceof Date) ? JSON.stringify(value) : String(value);

  try {
    if (config.format === 'date') {
      const date = dateOf(value);
      return Number.isNaN(date.getTime()) ? text : new Intl.DateTimeFormat(options.locale, options.dateFormatOptions ?? DEFAULT_DATE_FORMAT).format(date);
    }
    if (config.format === 'number' || config.format === 'currency') {
      const amount = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(amount)) return text;
      const style = config.format === 'currency' ? { style: 'currency' as const, currency: (config.currency || 'USD').toUpperCase() } : {};
      return new Intl.NumberFormat(options.locale, { ...options.numberFormatOptions, ...style }).format(amount);
    }
  } catch {
    // A locale or currency the browser does not know: the plain value is better than nothing.
  }
  return text;
}

/**
 * The document with the values filled in: every token becomes text. Call it when you publish or send the HTML the
 * editor saved. On a server, pass a `document` (jsdom, linkedom).
 */
export function resolveDataBindings(html: string, data: Record<string, unknown>, options: DataBindingFormatOptions & { document?: Document } = {}): string {
  const template = (options.document ?? document).createElement('template');
  template.innerHTML = html;
  Array.from((template.content ?? template).querySelectorAll(TOKEN)).forEach((token) => {
    const attribute = (name: string) => token.getAttribute(`data-binding-${name}`) || undefined;
    const config = { key: attribute('key') ?? '', fallback: attribute('fallback'), format: attribute('format') as DataBindingFormat | undefined, currency: attribute('currency') };
    token.replaceWith(formatValue(getPathValue(data, config.key), config, options));
  });
  return template.innerHTML;
}
