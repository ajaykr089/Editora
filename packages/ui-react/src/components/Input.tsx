import React from 'react';
import '@editora/ui-core/input';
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

export type InputProps = Omit<React.HTMLAttributes<HTMLElement>, 'onChange' | 'onInput'> & {
  children?: React.ReactNode;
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
  readOnly?: boolean;
  autofocus?: boolean;
  disabled?: boolean;
  counter?: boolean;
  /** The label rests in the field and moves out of the way on focus or with a value: into the border when `outlined`, to the top of the field when `filled`, `underlined` or `soft`, above it otherwise. */
  floatingLabel?: boolean;
  type?: string;
  name?: string;
  required?: boolean;
  pattern?: string;
  inputMode?: string;
  autoComplete?: string;
  min?: string | number;
  max?: string | number;
  step?: string | number;
  spellCheck?: boolean;
  placeholder?: string;
  headless?: boolean;
  /** `outlined`, `filled`, `underlined` and `soft` look the same on every field, so a form can mix them. */
  variant?: 'classic' | 'surface' | 'soft' | 'outlined' | 'filled' | 'underlined' | 'flushed' | 'minimal' | 'contrast' | 'elevated';
  tone?: 'default' | 'brand' | 'success' | 'warning' | 'danger';
  density?: 'default' | 'compact' | 'comfortable';
  shape?: 'default' | 'square' | 'soft' | 'pill';
  color?: string;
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
};

export type InputPrefixProps = React.HTMLAttributes<HTMLElement>;

export type InputSuffixProps = React.HTMLAttributes<HTMLElement>;

export type InputErrorProps = React.HTMLAttributes<HTMLElement>;

const InputRoot = React.forwardRef<HTMLElement, InputProps>(function Input(props, forwardedRef) {
  const {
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
    readOnly,
    autofocus,
    disabled,
    counter,
    floatingLabel,
    type,
    name,
    required,
    pattern,
    inputMode,
    autoComplete,
    min,
    max,
    step,
    spellCheck,
    placeholder,
    headless,
    variant,
    tone,
    density,
    shape,
    color,
    radius,
    label,
    description,
    descriptionPosition,
    children,
    ...rest
  } = props;

  const ref = useForwardedHostRef<HTMLElement>(forwardedRef);
  useTextValue(ref, { value, defaultValue, onChange, onInput, onCommit });

  const onDebouncedHandler = React.useCallback((event: Event) => {
    const detail = getCustomEventDetail<{ value?: string }>(event);
    if (typeof detail?.value === 'string') onDebouncedInput?.(detail.value);
  }, [onDebouncedInput]);

  const onClearHandler = React.useCallback(() => {
    onClear?.();
  }, [onClear]);

  useElementEventListeners(
    ref,
    [
      { type: 'debounced-input', listener: onDebouncedHandler },
      { type: 'clear', listener: onClearHandler as EventListener },
    ],
    [onDebouncedHandler, onClearHandler]
  );

  useElementAttributes(ref, (el) => {
    syncBooleanAttribute(el, 'clearable', clearable);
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
    syncBooleanAttribute(el, 'readonly', readOnly);
    syncBooleanAttribute(el, 'autofocus', autofocus);
    syncBooleanAttribute(el, 'disabled', disabled);
    syncBooleanAttribute(el, 'counter', counter);
    syncBooleanAttribute(el, 'floating-label', floatingLabel);
    syncStringAttribute(el, 'type', type ?? null);
    syncStringAttribute(el, 'name', name ?? null);
    syncBooleanAttribute(el, 'required', required);
    syncStringAttribute(el, 'pattern', pattern ?? null);
    syncStringAttribute(el, 'inputmode', inputMode ?? null);
    syncStringAttribute(el, 'autocomplete', autoComplete ?? null);
    syncStringAttribute(el, 'min', min != null && min !== '' ? String(min) : null);
    syncStringAttribute(el, 'max', max != null && max !== '' ? String(max) : null);
    syncStringAttribute(el, 'step', step != null && step !== '' ? String(step) : null);
    syncStringAttribute(el, 'spellcheck', typeof spellCheck === 'boolean' ? (spellCheck ? 'true' : 'false') : null);
    syncStringAttribute(el, 'placeholder', placeholder ?? null);
    syncBooleanAttribute(el, 'headless', headless);
    syncStringAttribute(el, 'variant', variant && variant !== 'classic' ? variant : null);
    syncStringAttribute(el, 'tone', tone && tone !== 'default' ? tone : null);
    syncStringAttribute(el, 'density', density && density !== 'default' ? density : null);
    syncStringAttribute(el, 'shape', shape && shape !== 'default' ? shape : null);
    syncStringAttribute(el, 'color', color ?? null);
    syncStringAttribute(el, 'radius', radius ? String(radius) : null);
    syncStringAttribute(el, 'label', label ?? null);
    syncStringAttribute(el, 'description', description ?? null);
    syncStringAttribute(el, 'description-position', descriptionPosition === 'below' ? 'below' : null);
  }, [
    clearable,
    debounce,
    validation,
    error,
    size,
    minlength,
    maxlength,
    readOnly,
    autofocus,
    disabled,
    counter,
    floatingLabel,
    type,
    name,
    required,
    pattern,
    inputMode,
    autoComplete,
    min,
    max,
    step,
    spellCheck,
    placeholder,
    headless,
    variant,
    tone,
    density,
    shape,
    color,
    radius,
    label,
    description,
    descriptionPosition
  ]);

  return createUIElement('ui-input', { ref, value: value ?? undefined, ...rest }, children);
});

InputRoot.displayName = 'Input';

/**
 * Input.Prefix - Renders content in the prefix slot
 * @example
 * ```tsx
 * <Input>
 *   <Input.Prefix>🔍</Input.Prefix>
 *   <Input.Suffix><button>Go</button></Input.Suffix>
 * </Input>
 * ```
 */
const InputPrefix = React.forwardRef<HTMLElement, InputPrefixProps>(
  function InputPrefix({ ...props }, ref) {
    return React.createElement('span', { ref, slot: 'prefix', ...props });
  }
);

InputPrefix.displayName = 'Input.Prefix';

/**
 * Input.Suffix - Renders content in the suffix slot
 * @example
 * ```tsx
 * <Input>
 *   <Input.Prefix>🔍</Input.Prefix>
 *   <Input.Suffix><button>Go</button></Input.Suffix>
 * </Input>
 * ```
 */
const InputSuffix = React.forwardRef<HTMLElement, InputSuffixProps>(
  function InputSuffix({ ...props }, ref) {
    return React.createElement('span', { ref, slot: 'suffix', ...props });
  }
);

InputSuffix.displayName = 'Input.Suffix';

/**
 * Input.Error - Renders error message in the error slot
 * @example
 * ```tsx
 * <Input validation="error">
 *   <Input.Error>Field is required</Input.Error>
 * </Input>
 * ```
 */
const InputError = React.forwardRef<HTMLElement, InputErrorProps>(
  function InputError({ ...props }, ref) {
    return React.createElement('span', { ref, slot: 'error', ...props });
  }
);

InputError.displayName = 'Input.Error';

export const Input = Object.assign(InputRoot, {
  Prefix: InputPrefix,
  Suffix: InputSuffix,
  Error: InputError,
});

export default Input;
