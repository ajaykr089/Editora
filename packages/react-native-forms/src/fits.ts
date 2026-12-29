import { parseDay, parseTime } from './day';
import { tidy } from './files';
import type { Field } from './types';

const isValue = (value: unknown) => typeof value === 'string' || typeof value === 'number';

/** Whether an answer has the shape its field gives it. */
export const fits = (field: Field, value: unknown): boolean => {
  switch (field.type) {
    case 'number': case 'rating': case 'slider': case 'result': return Number.isFinite(value);
    case 'yesno': return typeof value === 'boolean';
    case 'choice': return isValue(value);
    case 'choices': return Array.isArray(value) && value.every(isValue) && new Set(value).size === value.length;
    case 'date': return typeof value === 'string' && !!parseDay(value);
    case 'time': return typeof value === 'string' && value.length === 5 && !!parseTime(value);
    case 'text': return typeof value === 'string';
    case 'photo': case 'file': case 'signature': case 'location': return tidy(field, value) !== undefined;
    default: return Array.isArray(value);
  }
};
