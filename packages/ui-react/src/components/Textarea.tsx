import React from 'react';
import '@editora/ui-core/textarea';
import {
  createUIElement,
  getCustomEventDetail,
  syncBooleanAttribute,
  syncNumberAttribute,
  syncSharedStringAttribute,
  syncStringAttribute,
  useElementAttributes,
  useElementEventListeners,
  useForwardedHostRef,
  useTextValue,
} from './_internals';

type TextareaDetail = {
  value: string;
  length: number;
  name: string;
};

export type TextareaLabelProps = React.HTMLAttributes<HTMLElement>;
export type TextareaDescriptionProps = React.HTMLAttributes<HTMLElement>;
export type TextareaErrorProps = React.HTMLAttributes<HTMLElement>;

type BaseProps = Omit<React.HTMLAttributes<HTMLElement>, 'onChange' | 'onInput'> & {
  children?: React.ReactNode;
};

export type TextareaProps = BaseProps & {
  value?: string;
  /** Starting value of an uncontrolled field (written once, on mount). */
  defaultValue?: string;
  /** Every keystroke, like React's onChange on <input>. With `value`, the field is controlled. */
  onChange?: (value: string) => void;
  /** The edit was committed (blur, or Enter in a single-line field). */
  onCommit?: (value: string) => void;
  onInput?: (value: string) => void;
  onDebouncedInput?: (value: string) => void;
  onClear?: () => void;
  clearable?: boolean;
  debounce?: number;
  validation?: 'error' | 'success' | 'none';
  size?: 'sm' | 'md' | 'lg' | '1' | '2' | '3';
  minlength?: number;
  maxlength?: number;
  rows?: number;
  readOnly?: boolean;
  autofocus?: boolean;
  disabled?: boolean;
  name?: string;
  required?: boolean;
  placeholder?: string;
  resize?: 'none' | 'both' | 'horizontal' | 'vertical';
  /** `outlined`, `filled`, `underlined` and `soft` look the same on every field, so a form can mix them. */
  variant?: 'classic' | 'surface' | 'soft' | 'outlined' | 'filled' | 'underlined' | 'ghost' | 'contrast';
  color?: string;
  shape?: 'default' | 'pill';
  radius?: 'none' | 'large' | 'full' | string;
  label?: string;
  /**
   * An error message to show under the field (marks it invalid). Leave it out to let a surrounding
   * Form manage errors; going back to `undefined` (as with `error={errors.email}`) clears the message.
   */
  error?: string;
  description?: string;
  /** Put the description under the field instead of under the label. */
  descriptionPosition?: 'above' | 'below';
  autosize?: boolean;
  maxRows?: number;
  showCount?: boolean;
  /** Same as showCount, named like Input's prop. */
  counter?: boolean;
  density?: 'compact' | 'default' | 'comfortable';
  tone?: 'brand' | 'success' | 'warning' | 'danger';
  headless?: boolean;
};

const TextareaRoot = React.forwardRef<HTMLElement, TextareaProps>(function Textarea(
  {
    value,
    defaultValue,
    onChange,
    onCommit,
    onInput,
    onDebouncedInput,
    onClear,
    clearable,
    debounce,
    validation,
    error,
    size,
    minlength,
    maxlength,
    rows,
    readOnly,
    autofocus,
    disabled,
    name,
    required,
    placeholder,
    resize,
    variant,
    color,
    shape,
    radius,
    label,
    description,
    descriptionPosition,
    autosize,
    maxRows,
    showCount,
    counter,
    density,
    tone,
    headless,
    children,
    ...rest
  },
  forwardedRef
) {
  const ref = useForwardedHostRef<HTMLElement>(forwardedRef);
  useTextValue(ref, { value, defaultValue, onChange, onInput, onCommit });

  const debouncedHandler = React.useCallback((event: Event) => {
    const detail = getCustomEventDetail<TextareaDetail>(event);
    if (detail) onDebouncedInput?.(detail.value);
  }, [onDebouncedInput]);

  const clearHandler = React.useCallback(() => {
    onClear?.();
  }, [onClear]);

  useElementEventListeners(
    ref,
    [
      { type: 'debounced-input', listener: debouncedHandler },
      { type: 'clear', listener: clearHandler as EventListener },
    ],
    [debouncedHandler, clearHandler]
  );

  useElementAttributes(ref, (el) => {
    // Uncontrolled (no value prop): leave the value to the user and to defaultValue.
    if (value != null) syncStringAttribute(el, 'value', String(value));
    syncBooleanAttribute(el, 'clearable', clearable);
    syncBooleanAttribute(el, 'readonly', readOnly);
    syncBooleanAttribute(el, 'autofocus', autofocus);
    syncBooleanAttribute(el, 'disabled', disabled);
    syncBooleanAttribute(el, 'required', required);
    syncBooleanAttribute(el, 'autosize', autosize);
    syncBooleanAttribute(el, 'show-count', showCount ?? counter);
    syncBooleanAttribute(el, 'headless', headless);
    syncNumberAttribute(el, 'debounce', typeof debounce === 'number' && Number.isFinite(debounce) ? debounce : undefined);
    // `error` and `validation` are shared with a surrounding Form: leaving both props out hands them
    // back, which removes what this wrapper wrote and keeps what the Form wrote.
    syncSharedStringAttribute(el, 'data-error', error === undefined ? undefined : error || null);
    syncSharedStringAttribute(
      el,
      'validation',
      validation && validation !== 'none'
        ? validation
        : error
          ? 'error'
          : validation === 'none' || error === ''
            ? null
            : undefined,
      // a Form's error is still showing: it needs `validation="error"` as much as this wrapper did
      el.hasAttribute('data-error')
    );
    syncStringAttribute(el, 'size', size && size !== 'md' && size !== '2' ? String(size) : null);
    syncNumberAttribute(el, 'minlength', minlength);
    syncNumberAttribute(el, 'maxlength', maxlength);
    syncNumberAttribute(el, 'rows', rows);
    syncStringAttribute(el, 'name', name || null);
    syncStringAttribute(el, 'placeholder', placeholder || null);
    syncStringAttribute(el, 'resize', resize || null);
    syncStringAttribute(el, 'variant', variant && variant !== 'classic' ? variant : null);
    syncStringAttribute(el, 'color', color || null);
    syncStringAttribute(el, 'shape', shape && shape !== 'default' ? shape : null);
    syncStringAttribute(el, 'radius', radius ? String(radius) : null);
    syncStringAttribute(el, 'label', label || null);
    syncStringAttribute(el, 'description', description || null);
    syncStringAttribute(el, 'description-position', descriptionPosition === 'below' ? 'below' : null);
    syncNumberAttribute(el, 'max-rows', maxRows);
    syncStringAttribute(el, 'density', density && density !== 'default' ? density : null);
    syncStringAttribute(el, 'tone', tone && tone !== 'brand' ? tone : null);
  }, [
    value,
    clearable,
    debounce,
    validation,
    error,
    size,
    minlength,
    maxlength,
    rows,
    readOnly,
    autofocus,
    disabled,
    name,
    required,
    placeholder,
    resize,
    variant,
    color,
    shape,
    radius,
    label,
    description,
    autosize,
    maxRows,
    showCount,
    counter,
    density,
    tone,
    headless,
    descriptionPosition
  ]);

  return createUIElement('ui-textarea', { ref, ...rest }, children);
});

TextareaRoot.displayName = 'Textarea';

const TextareaLabel = React.forwardRef<HTMLElement, TextareaLabelProps>(
  function TextareaLabel({ ...props }, ref) {
    return React.createElement('span', { ref, slot: 'label', ...props });
  }
);
TextareaLabel.displayName = 'Textarea.Label';

const TextareaDescription = React.forwardRef<HTMLElement, TextareaDescriptionProps>(
  function TextareaDescription({ ...props }, ref) {
    return React.createElement('span', { ref, slot: 'description', ...props });
  }
);
TextareaDescription.displayName = 'Textarea.Description';

const TextareaError = React.forwardRef<HTMLElement, TextareaErrorProps>(
  function TextareaError({ ...props }, ref) {
    return React.createElement('span', { ref, slot: 'error', ...props });
  }
);
TextareaError.displayName = 'Textarea.Error';

export const Textarea = Object.assign(TextareaRoot, {
  Label: TextareaLabel,
  Description: TextareaDescription,
  Error: TextareaError,
});

export default Textarea;
