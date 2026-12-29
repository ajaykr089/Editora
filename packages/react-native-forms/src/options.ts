import { isAnswered, isObject, own, type Scope } from './rules';
import type { Option, OptionsFrom } from './types';

const PLACE = /\{([^{}]*)\}/g;

/** The names of the fields whose answers are part of the address. */
export const namesIn = (url: string) => [...url.matchAll(PLACE)].map((found) => found[1]);

/** An answer may change what is asked for, but never who is asked. */
export function isAddress(url: unknown): boolean {
  if (typeof url !== 'string' || !url) return false;
  if (/^https?:\/\//i.test(url)) return /^https?:\/\/[^\s/?#{}\\]+(?:[/?#]|$)/i.test(url);
  // One of the app itself, which it hands to its own `loadOptions`.
  return !/^(?:[a-z][a-z\d+.-]*:|[/\\]{2}|\{)/i.test(url);
}

/** The address with the answers in it, or the first field that has none yet. */
export function addressOf({ url }: OptionsFrom, scope: Scope): { url: string } | { needs: string } {
  let needs: string | undefined;
  const made = url.replace(PLACE, (_, name: string) => {
    const value = scope.read(name);
    const text = Array.isArray(value) ? value.join(',') : String(value ?? '');
    // Dots alone would lead to another folder of the server.
    if (!isAnswered(value) || /^\s*\.{1,2}\s*$/.test(text)) needs ??= name;
    // Half of an emoji cannot be written in an address.
    else try { return encodeURIComponent(text); } catch { needs ??= name; }
    return '';
  });
  return needs === undefined ? { url: made } : { needs };
}

const dig = (from: unknown, path: string) => path.split('.').filter(Boolean).reduce<unknown>((at, part) => (typeof at === 'object' && at !== null && own(at, part) ? (at as Record<string, unknown>)[part] : undefined), from);
const isValue = (value: unknown): value is string | number => (typeof value === 'string' && value !== '') || Number.isFinite(value);

/** Takes the options out of what a server has sent. Throws when there is no list. */
export function readOptions(data: unknown, { path = '', value = 'value', label = 'label' }: OptionsFrom): Option[] {
  const list = dig(data, path);
  if (!Array.isArray(list)) throw new Error(`There is no list of options${path ? ` at "${path}"` : ''} in the answer of the server.`);
  const found = new Map<string | number, Option>();
  for (const one of list) {
    const [mine, name] = isObject(one) ? [dig(one, value), dig(one, label)] : [one, one];
    if (isValue(mine) && !found.has(mine)) found.set(mine, { value: mine, label: isValue(name) ? String(name) : String(mine) });
  }
  return [...found.values()];
}

export interface OptionsRequest {
  /** With the answers already in it. */
  url: string;
  /** The field, such as `city`. Also the one of a row. */
  name: string;
  language?: string;
}
export type LoadOptions = (request: OptionsRequest) => Promise<unknown>;

const LONGEST = 20000;

/** Asks a server for JSON, without cookies. */
export const fetchOptions: LoadOptions = async ({ url, language }) => {
  if (!/^https?:\/\//i.test(url)) throw new Error(`"${url}" is no web address. Give the form a "loadOptions" that knows it.`);
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), LONGEST);
  try {
    const answer = await fetch(url, { headers: { Accept: 'application/json', ...(language && { 'Accept-Language': language }) }, credentials: 'omit', signal: stop.signal });
    if (!answer.ok) throw new Error(`The server answered with ${answer.status}.`);
    return await answer.json();
  } finally {
    clearTimeout(timer);
  }
};
