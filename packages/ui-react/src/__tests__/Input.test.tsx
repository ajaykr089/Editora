import React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Input } from '../components/Input';
import { Textarea } from '../components/Textarea';

describe('Input and Textarea error prop', () => {
  it('shows the message and marks the field invalid, like Select', () => {
    const { container, rerender } = render(<><Input label="Title" error="Titles need 4 characters." /><Textarea label="Body" error="Write something." /></>);
    const input = container.querySelector('ui-input')!;
    const textarea = container.querySelector('ui-textarea')!;
    expect(input.getAttribute('data-error')).toBe('Titles need 4 characters.');
    expect(input.getAttribute('validation')).toBe('error');
    expect(textarea.getAttribute('data-error')).toBe('Write something.');
    rerender(<><Input label="Title" error="" /><Textarea label="Body" error="" /></>);
    expect(input.hasAttribute('data-error')).toBe(false);
    expect(input.hasAttribute('validation')).toBe(false);
    expect(textarea.hasAttribute('data-error')).toBe(false);
  });

  it('leaves errors alone without the prop (a Form manages them)', () => {
    const { container } = render(<Input label="Title" />);
    const input = container.querySelector('ui-input')!;
    input.setAttribute('data-error', 'From the form');
    expect(input.getAttribute('data-error')).toBe('From the form');
  });
});

describe('Textarea counter', () => {
  it('counter shows the character count, as on Input', () => {
    const { container } = render(<Textarea label="Note" counter />);
    expect(container.querySelector('ui-textarea')!.hasAttribute('show-count')).toBe(true);
  });
});

describe('Input and Textarea error prop going back to undefined', () => {
  it('clears the message it showed, as with error={errors.email}', () => {
    const view = (errors: { title?: string; body?: string }) => (
      <><Input label="Title" error={errors.title} /><Textarea label="Body" error={errors.body} /></>
    );
    const { container, rerender } = render(view({ title: 'Titles need 4 characters.', body: 'Write something.' }));
    const input = container.querySelector('ui-input')!;
    const textarea = container.querySelector('ui-textarea')!;
    expect(input.getAttribute('data-error')).toBe('Titles need 4 characters.');
    expect(textarea.getAttribute('validation')).toBe('error');

    rerender(view({}));
    for (const field of [input, textarea]) {
      expect(field.hasAttribute('data-error')).toBe(false);
      expect(field.hasAttribute('validation')).toBe(false);
      expect(field.shadowRoot!.textContent).not.toMatch(/Titles need 4 characters\.|Write something\./);
    }
  });

  it('clears a validation prop it set once the prop is left out', () => {
    const { container, rerender } = render(<Input label="Title" validation="success" />);
    const input = container.querySelector('ui-input')!;
    expect(input.getAttribute('validation')).toBe('success');
    rerender(<Input label="Title" />);
    expect(input.hasAttribute('validation')).toBe(false);
  });

  it('keeps an error a Form set, also when other props change', () => {
    const { container, rerender } = render(<Input label="Title" error="Mine" />);
    const input = container.querySelector('ui-input')!;
    // the Form replaces the wrapper's message with its own
    input.setAttribute('data-error', 'From the form');
    input.setAttribute('validation', 'error');
    rerender(<Input label="Title" />);
    expect(input.getAttribute('data-error')).toBe('From the form');
    expect(input.getAttribute('validation')).toBe('error');

    rerender(<Input label="Title" disabled />);
    expect(input.getAttribute('data-error')).toBe('From the form');
    expect(input.getAttribute('validation')).toBe('error');
  });
});
