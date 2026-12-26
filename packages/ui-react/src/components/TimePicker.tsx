import React from 'react';
import '@editora/ui-core/time-picker';
import {
  createUIElement,
  getCustomEventDetail,
  serializeTranslations,
  syncBooleanAttribute,
  syncDefaultOnAttribute,
  syncNumberAttribute,
  syncSharedStringAttribute,
  syncStringAttribute,
  useElementAttributes,
  useElementEventListeners,
  useForwardedHostRef,
} from './_internals';

export type TimePickerDetail = {
  mode: 'time';
  value: string | null;
  source: string;
};

export type TimePickerProps = Omit<React.HTMLAttributes<HTMLElement>, 'onChange' | 'onInput' | 'onOpen' | 'onClose' | 'onInvalid'> & {
  value?: string;
  defaultValue?: string;
  open?: boolean;
  defaultOpen?: boolean;
  format?: '24h' | '12h';
  step?: number;
  seconds?: boolean;
  stepSeconds?: number;
  min?: string;
  max?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  name?: string;
  clearable?: boolean;
  allowInput?: boolean;
  mode?: 'popover' | 'inline';
  label?: string;
  hint?: string;
  /** Helper text under the label: the same as `hint`, named like the other fields' prop. */
  description?: string;
  error?: string;
  locale?: string;
  translations?: Record<string, string> | string;
  /** `outlined`, `filled`, `underlined` and `soft` look the same on every field, so a form can mix them. */
  variant?: 'default' | 'outlined' | 'filled' | 'underlined' | 'soft' | 'contrast';
  shape?: 'default' | 'pill';
  onInput?: (detail: TimePickerDetail) => void;
  onChange?: (detail: TimePickerDetail) => void;
  onValueChange?: (value: string | null) => void;
  onOpen?: () => void;
  onClose?: () => void;
  onInvalid?: (detail: { raw: string; reason: string }) => void;
};

export const TimePicker = React.forwardRef<HTMLElement, TimePickerProps>(function TimePicker(
  {
    value,
    defaultValue,
    open,
    defaultOpen,
    format,
    step,
    seconds,
    stepSeconds,
    min,
    max,
    disabled,
    readOnly,
    required,
    name,
    clearable,
    allowInput,
    mode,
    label,
    hint,
    description,
    error,
    locale,
    translations,
    shape,
    variant,
    onInput,
    onChange,
    onValueChange,
    onOpen,
    onClose,
    onInvalid,
    children,
    ...rest
  },
  forwardedRef
) {
  const ref = useForwardedHostRef<HTMLElement>(forwardedRef);

  const handleInput = React.useCallback((event: Event) => {
    const detail = getCustomEventDetail<TimePickerDetail>(event);
    if (!detail) return;
    onInput?.(detail);
  }, [onInput]);

  const handleChange = React.useCallback((event: Event) => {
    const detail = getCustomEventDetail<TimePickerDetail>(event);
    if (!detail) return;
    onChange?.(detail);
    onValueChange?.(detail.value);
  }, [onChange, onValueChange]);

  const handleInvalid = React.useCallback((event: Event) => {
    const detail = getCustomEventDetail<{ raw: string; reason: string }>(event);
    if (!detail) return;
    onInvalid?.(detail);
  }, [onInvalid]);

  useElementEventListeners(
    ref,
    [
      { type: 'input', listener: handleInput },
      { type: 'change', listener: handleChange },
      { type: 'open', listener: onOpen as EventListener | undefined },
      { type: 'close', listener: onClose as EventListener | undefined },
      { type: 'invalid', listener: handleInvalid },
    ],
    [handleInput, handleChange, onOpen, onClose, handleInvalid]
  );

  useElementAttributes(ref, (el) => {
    // Only when controlled: writing null on every sync wiped an uncontrolled pick whenever another prop changed.
    if (value !== undefined) syncStringAttribute(el, 'value', value ?? null);
    syncStringAttribute(el, 'default-value', defaultValue ?? null);
    if (typeof open === 'boolean') syncBooleanAttribute(el, 'open', open);
    // Uncontrolled (defaultOpen or the user opened it): leave the element's own open state alone.
    syncBooleanAttribute(el, 'default-open', defaultOpen);
    syncStringAttribute(el, 'format', format && format !== '24h' ? format : null);
    syncNumberAttribute(el, 'step', step);
    syncBooleanAttribute(el, 'seconds', seconds);
    syncNumberAttribute(el, 'step-seconds', stepSeconds);
    syncStringAttribute(el, 'min', min ?? null);
    syncStringAttribute(el, 'max', max ?? null);
    syncBooleanAttribute(el, 'disabled', disabled);
    syncBooleanAttribute(el, 'readonly', readOnly);
    syncBooleanAttribute(el, 'required', required);
    syncStringAttribute(el, 'name', name ?? null);
    syncDefaultOnAttribute(el, 'clearable', clearable);
    syncDefaultOnAttribute(el, 'allow-input', allowInput);
    syncStringAttribute(el, 'mode', mode && mode !== 'popover' ? mode : null);
    syncStringAttribute(el, 'label', label ?? null);
    syncStringAttribute(el, 'hint', hint ?? description ?? null);
    syncSharedStringAttribute(el, 'error', error === undefined ? undefined : error || null);
    syncStringAttribute(el, 'locale', locale ?? null);
    syncStringAttribute(el, 'translations', serializeTranslations(translations));
    syncStringAttribute(el, 'variant', variant && variant !== 'default' ? variant : null);
    syncStringAttribute(el, 'shape', shape && shape !== 'default' ? shape : null);
  }, [
    value,
    defaultValue,
    open,
    defaultOpen,
    format,
    step,
    seconds,
    stepSeconds,
    min,
    max,
    disabled,
    readOnly,
    required,
    name,
    clearable,
    allowInput,
    mode,
    label,
    hint,
    description,
    error,
    locale,
    translations,
    shape,
    variant
  ]);

  return createUIElement('ui-time-picker', { ref, ...rest }, children);
});

TimePicker.displayName = 'TimePicker';

export default TimePicker;
