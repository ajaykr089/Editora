import React from 'react';
import {
  Box, Combobox, DateField, DatePicker, DateRangePicker, DateRangeTimePicker, DateTimePicker, Input, MultiSelect,
  NumberField, PasswordField, Select, Textarea, TimeField, TimePicker
} from '@editora/ui-react';

export default {
  title: 'UI/Field looks',
  parameters: { layout: 'padded' }
};

const LOOKS = [
  { name: 'Default', props: {} },
  { name: 'outlined', props: { variant: 'outlined' } },
  { name: 'filled', props: { variant: 'filled' } },
  { name: 'underlined', props: { variant: 'underlined' } },
  { name: 'soft', props: { variant: 'soft' } },
  { name: 'shape="pill"', props: { shape: 'pill' } }
] as const;

type Look = { variant?: 'outlined' | 'filled' | 'underlined' | 'soft'; shape?: 'pill' };
type State = { disabled?: boolean; invalid?: boolean };

const people = [{ value: 'ada', label: 'Ada' }, { value: 'alan', label: 'Alan' }];

/** Every field, with the props that put it in the error state (their names differ from field to field). */
const FIELDS: Array<[string, (look: Look, state: State) => React.ReactNode]> = [
  ['Input', (look, { disabled, invalid }) => <Input label="Name" placeholder="Ada Lovelace" disabled={disabled} validation={invalid ? 'error' : undefined} {...look} />],
  ['PasswordField', (look, { disabled, invalid }) => <PasswordField label="Password" value="secret" disabled={disabled} validation={invalid ? 'error' : undefined} {...look} />],
  ['Textarea', (look, { disabled, invalid }) => <Textarea label="Notes" placeholder="Anything else" rows={2} disabled={disabled} validation={invalid ? 'error' : undefined} {...look} />],
  ['Select', (look, { disabled, invalid }) => (
    <Select label="Role" value="editor" disabled={disabled} validation={invalid ? 'error' : undefined} {...look}>
      <Select.Option value="editor">Editor</Select.Option>
      <Select.Option value="viewer">Viewer</Select.Option>
    </Select>
  )],
  ['Combobox', (look, { disabled, invalid }) => (
    <Combobox label="City" placeholder="Pick one" disabled={disabled} validation={invalid ? 'error' : undefined} style={{ '--ui-combobox-min-width': 0 } as React.CSSProperties} {...look}>
      <option value="pune">Pune</option>
      <option value="oslo">Oslo</option>
    </Combobox>
  )],
  ['NumberField', (look, { disabled, invalid }) => <NumberField label="Seats" defaultValue={4} disabled={disabled} invalid={invalid} {...look} />],
  ['MultiSelect', (look, { disabled, invalid }) => <MultiSelect label="Reviewers" options={people} value={['ada']} disabled={disabled} error={invalid ? 'Pick two' : undefined} {...look} />],
  ['DatePicker', (look, { disabled, invalid }) => <DatePicker label="Day" defaultValue="2026-12-26" disabled={disabled} error={invalid ? 'Too late' : undefined} {...look} />],
  ['DateRangePicker', (look, { disabled, invalid }) => <DateRangePicker label="Holiday" disabled={disabled} error={invalid ? 'Required' : undefined} {...look} />],
  ['DateTimePicker', (look, { disabled, invalid }) => <DateTimePicker label="Publish at" disabled={disabled} error={invalid ? 'Required' : undefined} {...look} />],
  ['DateRangeTimePicker', (look, { disabled, invalid }) => <DateRangeTimePicker label="Shift" disabled={disabled} error={invalid ? 'Required' : undefined} {...look} />],
  ['TimePicker', (look, { disabled, invalid }) => <TimePicker label="Time" defaultValue="10:30" disabled={disabled} error={invalid ? 'Too early' : undefined} {...look} />],
  ['DateField', (look, { disabled, invalid }) => <DateField label="Born" value="1990-12-10" disabled={disabled} error={invalid ? 'Required' : undefined} {...look} />],
  ['TimeField', (look, { disabled, invalid }) => <TimeField label="Wake up" value="07:15" disabled={disabled} error={invalid ? 'Required' : undefined} {...look} />]
];

const cell: React.CSSProperties = { padding: '10px 8px', verticalAlign: 'bottom', textAlign: 'start' };

const LooksTable = ({ state = {} }: { state?: State }) => (
  <Box style={{ overflowX: 'auto' }}>
    <table style={{ borderCollapse: 'collapse', tableLayout: 'fixed', minInlineSize: 1240, inlineSize: '100%', font: '13px system-ui, sans-serif', color: 'var(--ui-color-text)' }}>
      <thead>
        <tr>
          <th scope="col" style={{ ...cell, inlineSize: 140 }}>Field</th>
          {LOOKS.map((look) => <th key={look.name} scope="col" style={cell}>{look.name}</th>)}
        </tr>
      </thead>
      <tbody>
        {FIELDS.map(([name, field]) => (
          <tr key={name}>
            <th scope="row" style={cell}>{name}</th>
            {LOOKS.map((look) => <td key={look.name} style={cell}>{field(look.props, state)}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  </Box>
);

/** Every look on every field. */
export const EveryFieldEveryLook = () => <LooksTable />;
export const Errors = () => <LooksTable state={{ invalid: true }} />;
export const Disabled = () => <LooksTable state={{ disabled: true }} />;
export const RightToLeft = () => <div dir="rtl"><LooksTable /></div>;

/** `floatingLabel`: where the label goes depends on the look. */
export const FloatingLabels = () => (
  <Box style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 24, maxInlineSize: 900, alignItems: 'end' }}>
    {(['outlined', 'filled', 'underlined', 'soft', 'classic'] as const).map((variant) => (
      <React.Fragment key={variant}>
        <Input floatingLabel required label="Full name" placeholder="Ada Lovelace" variant={variant} />
        <Input floatingLabel label="Full name" defaultValue="Ada Lovelace" variant={variant} />
        <PasswordField floatingLabel label="Password" value="secret" validation="error" variant={variant} />
      </React.Fragment>
    ))}
  </Box>
);
