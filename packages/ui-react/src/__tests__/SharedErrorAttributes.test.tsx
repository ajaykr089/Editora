import React from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DateField, TimeField } from '../components/DateField';
import { DatePicker } from '../components/DatePicker';
import { DateRangePicker } from '../components/DateRangePicker';
import { DateRangeTimePicker } from '../components/DateRangeTimePicker';
import { DateTimePicker } from '../components/DateTimePicker';
import { Form } from '../components/Form';
import { MultiSelect } from '../components/MultiSelect';
import { NumberField } from '../components/NumberField';
import { PasswordField } from '../components/PasswordField';
import { PinInput } from '../components/PinInput';
import { Select } from '../components/Select';
import { TimePicker } from '../components/TimePicker';
import { TransferList } from '../components/TransferList';

afterEach(() => { document.body.innerHTML = ''; });

type Case = {
  name: string;
  tag: string;
  /** The attribute the `error` prop writes. */
  errorAttr: string;
  /** Other attributes a Form's setError writes on this element. */
  formFlags: Record<string, string>;
  render: (props: { error?: string; disabled?: boolean }) => React.ReactElement;
};

const cases: Case[] = [
  { name: 'PasswordField', tag: 'ui-password-field', errorAttr: 'data-error', formFlags: { validation: 'error' }, render: (p) => <PasswordField label="Password" {...p} /> },
  { name: 'NumberField', tag: 'ui-number-field', errorAttr: 'data-error', formFlags: { invalid: '' }, render: (p) => <NumberField label="Count" {...p} /> },
  { name: 'DateField', tag: 'ui-date-field', errorAttr: 'data-error', formFlags: {}, render: (p) => <DateField label="Day" {...p} /> },
  { name: 'TimeField', tag: 'ui-time-field', errorAttr: 'data-error', formFlags: {}, render: (p) => <TimeField label="Time" {...p} /> },
  { name: 'MultiSelect', tag: 'ui-multi-select', errorAttr: 'data-error', formFlags: {}, render: (p) => <MultiSelect label="Tags" options={[{ value: 'a', label: 'A' }]} {...p} /> },
  { name: 'Select', tag: 'ui-select', errorAttr: 'error', formFlags: { validation: 'error' }, render: (p) => <Select label="Plan" {...p}><option value="a">A</option></Select> },
  { name: 'PinInput', tag: 'ui-pin-input', errorAttr: 'error', formFlags: { invalid: '' }, render: (p) => <PinInput label="Code" {...p} /> },
  { name: 'TransferList', tag: 'ui-transfer-list', errorAttr: 'error', formFlags: { invalid: '' }, render: (p) => <TransferList label="Members" options={[{ value: 'a', label: 'A' }]} {...p} /> },
  { name: 'DatePicker', tag: 'ui-date-picker', errorAttr: 'error', formFlags: { 'data-error': 'From the form', 'data-form-error': '' }, render: (p) => <DatePicker label="Day" {...p} /> },
  { name: 'DateRangePicker', tag: 'ui-date-range-picker', errorAttr: 'error', formFlags: { 'data-error': 'From the form', 'data-form-error': '' }, render: (p) => <DateRangePicker label="Trip" {...p} /> },
  { name: 'DateTimePicker', tag: 'ui-date-time-picker', errorAttr: 'error', formFlags: { 'data-error': 'From the form', 'data-form-error': '' }, render: (p) => <DateTimePicker label="When" {...p} /> },
  { name: 'DateRangeTimePicker', tag: 'ui-date-range-time-picker', errorAttr: 'error', formFlags: { 'data-error': 'From the form', 'data-form-error': '' }, render: (p) => <DateRangeTimePicker label="Booking" {...p} /> },
  { name: 'TimePicker', tag: 'ui-time-picker', errorAttr: 'error', formFlags: { 'data-error': 'From the form', 'data-form-error': '' }, render: (p) => <TimePicker label="Time" {...p} /> },
];

describe.each(cases)('$name error prop and a Form', ({ tag, errorAttr, formFlags, render: view }) => {
  it('keeps an error a Form set when the wrapper re-renders', () => {
    const { container, rerender } = render(view({}));
    const el = container.querySelector(tag)!;
    // what the Form's setError writes
    el.setAttribute(errorAttr, 'From the form');
    for (const [name, value] of Object.entries(formFlags)) el.setAttribute(name, value);

    rerender(view({ disabled: true }));
    rerender(view({ disabled: false }));
    expect(el.getAttribute(errorAttr)).toBe('From the form');
    for (const [name, value] of Object.entries(formFlags)) expect(el.getAttribute(name)).toBe(value);
  });

  it('clears its own error when the prop goes back to undefined', () => {
    const { container, rerender } = render(view({ error: 'Mine' }));
    const el = container.querySelector(tag)!;
    expect(el.getAttribute(errorAttr)).toBe('Mine');
    rerender(view({}));
    expect(el.hasAttribute(errorAttr)).toBe(false);
  });

  it('clears any error with error=""', () => {
    const { container, rerender } = render(view({}));
    const el = container.querySelector(tag)!;
    el.setAttribute(errorAttr, 'From the form');
    rerender(view({ error: '' }));
    expect(el.hasAttribute(errorAttr)).toBe(false);
  });
});

describe('invalid prop on fields a Form also marks invalid', () => {
  it('keeps the Form\'s invalid flag when invalid is left out or false, and removes its own', () => {
    const { container, rerender } = render(<NumberField label="Count" />);
    const el = container.querySelector('ui-number-field')!;
    el.setAttribute('invalid', '');
    rerender(<NumberField label="Count" invalid={false} />);
    expect(el.hasAttribute('invalid')).toBe(true);

    el.removeAttribute('invalid');
    rerender(<NumberField label="Count" invalid />);
    expect(el.hasAttribute('invalid')).toBe(true);
    rerender(<NumberField label="Count" />);
    expect(el.hasAttribute('invalid')).toBe(false);
  });
});

describe('with a real Form', () => {
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });

  it('a server error on a PasswordField survives a re-render of the field', async () => {
    const view = (errors?: Record<string, string>, disabled = false) => (
      <Form errors={errors}><PasswordField name="password" label="Password" disabled={disabled} /></Form>
    );
    const { container, rerender } = render(view());
    await settle();
    const errors = { password: 'Too weak' };
    rerender(view(errors));
    await settle();
    const field = container.querySelector('ui-password-field')!;
    expect(field.getAttribute('data-error')).toBe('Too weak');
    expect(field.getAttribute('validation')).toBe('error');

    rerender(view(errors, true));
    await settle();
    expect(field.getAttribute('data-error')).toBe('Too weak');
    expect(field.getAttribute('validation')).toBe('error');
  });
});
