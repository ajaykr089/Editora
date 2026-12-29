import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';

/** A value that is kept on the phone, for as many components as use it. */
export interface Kept<T> {
  get: () => T;
  set: (change: T | ((before: T) => T)) => void;
  subscribe: (listener: () => void) => () => void;
}

/** `read` checks what was stored: an older version of the app may have written it. */
export function keep<T>(name: string, read: (stored: unknown) => T): Kept<T> {
  let value: T | undefined;
  const listeners = new Set<() => void>();
  const get = (): T => {
    if (value === undefined) {
      let stored: unknown;
      try {
        stored = JSON.parse(Storage.getItemSync(name) ?? 'null');
      } catch {
        stored = null;
      }
      value = read(stored);
    }
    return value;
  };
  return {
    get,
    set(change) {
      value = typeof change === 'function' ? (change as (before: T) => T)(get()) : change;
      listeners.forEach((listener) => listener());
      Storage.setItem(name, JSON.stringify(value)).catch((error) => console.warn(`${name} was not saved`, error));
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const useKept = <T,>(kept: Kept<T>): T => useSyncExternalStore(kept.subscribe, kept.get, kept.get);
