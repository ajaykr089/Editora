import type { Choice, Option } from './types';

export const asOption = (option: Choice): Option => (typeof option === 'string' ? { value: option, label: option } : option);

/** Options that the form does not hold, by the name of the field: `{ city: [{ value: 'ber', label: 'Berlin' }] }`. */
export type KnownOptions = Record<string, readonly Choice[]>;

export const knownOf = (options: KnownOptions = {}) => (name: string): readonly Option[] | undefined =>
  Object.prototype.hasOwnProperty.call(options, name) ? options[name].map(asOption) : undefined;
