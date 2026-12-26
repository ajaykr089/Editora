import React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Combobox } from '../components/Combobox';
import { DateField, TimeField } from '../components/DateField';
import { DatePicker } from '../components/DatePicker';
import { DateRangePicker } from '../components/DateRangePicker';
import { DateRangeTimePicker } from '../components/DateRangeTimePicker';
import { DateTimePicker } from '../components/DateTimePicker';
import { Input } from '../components/Input';
import { MultiSelect } from '../components/MultiSelect';
import { NumberField } from '../components/NumberField';
import { PasswordField } from '../components/PasswordField';
import { Select } from '../components/Select';
import { Textarea } from '../components/Textarea';
import { TimePicker } from '../components/TimePicker';

const FIELDS = {
  Input, PasswordField, Textarea, Select, Combobox, NumberField, MultiSelect,
  DatePicker, DateRangePicker, DateTimePicker, DateRangeTimePicker, TimePicker, DateField, TimeField
} as Record<string, React.ElementType>;

describe('the looks every field shares', () => {
  it.each(Object.keys(FIELDS))('%s passes variant and shape on, and takes them off again', (name) => {
    const Field = FIELDS[name];
    const { container, rerender } = render(<Field label="Label" />);
    const el = container.firstElementChild!;
    for (const variant of ['outlined', 'filled', 'underlined', 'soft']) {
      rerender(<Field label="Label" variant={variant} shape="pill" />);
      expect(container.firstElementChild).toBe(el);
      expect(el.getAttribute('variant')).toBe(variant);
      expect(el.getAttribute('shape')).toBe('pill');
    }
    rerender(<Field label="Label" />);
    expect(el.hasAttribute('variant')).toBe(false);
    expect(el.hasAttribute('shape')).toBe(false);
  });
});
