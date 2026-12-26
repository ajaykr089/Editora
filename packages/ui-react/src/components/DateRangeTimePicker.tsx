import React from 'react';
import '@editora/ui-core/date-range-time-picker';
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

export type DateRangeTimePickerDetail = {
  mode: 'datetimerange';
  start: string | null;
  end: string | null;
  value: { start: string; end: string } | null;
  source: string;
};

export type DateRangeTimePickerProps = Omit<React.HTMLAttributes<HTMLElement>, 'onChange' | 'onInput' | 'onOpen' | 'onClose' | 'onInvalid'> & {
  value?: string;
  defaultValue?: string;
  open?: boolean;
  defaultOpen?: boolean;
  min?: string;
  max?: string;
  locale?: string;
  translations?: Record<string, string> | string;
  weekStart?: 0 | 1 | 6;
  size?: 'sm' | 'md' | 'lg';
  bare?: boolean;
  /** `outlined`, `filled`, `underlined` and `soft` look the same on every field, so a form can mix them. */
  variant?: 'default' | 'outlined' | 'filled' | 'underlined' | 'soft' | 'contrast';
  shape?: 'default' | 'square' | 'soft' | 'pill';
  step?: number;
  autoNormalize?: boolean;
  allowPartial?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  name?: string;
  closeOnSelect?: boolean;
  clearable?: boolean;
  mode?: 'popover' | 'inline';
  showFooter?: boolean;
  label?: string;
  hint?: string;
  /** Helper text under the label: the same as `hint`, named like the other fields' prop. */
  description?: string;
  error?: string;
  onInput?: (detail: DateRangeTimePickerDetail) => void;
  onChange?: (detail: DateRangeTimePickerDetail) => void;
  onValueChange?: (value: string | null) => void;
  onOpen?: () => void;
  onClose?: () => void;
  onInvalid?: (detail: { raw: string; reason: string }) => void;
};

export const DateRangeTimePicker = React.forwardRef<HTMLElement, DateRangeTimePickerProps>(
  function DateRangeTimePicker(
    {
      value,
      defaultValue,
      open,
      defaultOpen,
      min,
      max,
      locale,
      translations,
      weekStart,
      size,
      bare,
      shape,
      variant,
      step,
      autoNormalize,
      allowPartial,
      disabled,
      readOnly,
      required,
      name,
      closeOnSelect,
      clearable,
      mode,
      showFooter,
      label,
      hint,
      description,
      error,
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
      const detail = getCustomEventDetail<DateRangeTimePickerDetail>(event);
      if (!detail) return;
      onInput?.(detail);
    }, [onInput]);

    const handleChange = React.useCallback((event: Event) => {
      const detail = getCustomEventDetail<DateRangeTimePickerDetail>(event);
      if (!detail) return;
      onChange?.(detail);
      onValueChange?.(detail.value ? JSON.stringify(detail.value) : null);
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
      syncStringAttribute(el, 'min', min ?? null);
      syncStringAttribute(el, 'max', max ?? null);
      syncStringAttribute(el, 'locale', locale ?? null);
      syncStringAttribute(el, 'translations', serializeTranslations(translations));
      syncStringAttribute(el, 'week-start', typeof weekStart === 'number' ? String(weekStart) : null);
      syncStringAttribute(el, 'size', size && size !== 'md' ? size : null);
      syncBooleanAttribute(el, 'bare', bare);
      syncStringAttribute(el, 'variant', variant && variant !== 'default' ? variant : null);
      syncStringAttribute(el, 'shape', shape && shape !== 'default' ? shape : null);
      syncNumberAttribute(el, 'step', step);
      syncDefaultOnAttribute(el, 'auto-normalize', autoNormalize);
      syncDefaultOnAttribute(el, 'allow-partial', allowPartial);
      syncBooleanAttribute(el, 'disabled', disabled);
      syncBooleanAttribute(el, 'readonly', readOnly);
      syncBooleanAttribute(el, 'required', required);
      syncStringAttribute(el, 'name', name ?? null);
      syncBooleanAttribute(el, 'close-on-select', closeOnSelect);
      syncDefaultOnAttribute(el, 'clearable', clearable);
      syncStringAttribute(el, 'mode', mode && mode !== 'popover' ? mode : null);
      syncStringAttribute(el, 'show-footer', typeof showFooter === 'boolean' ? String(showFooter) : null);
      syncStringAttribute(el, 'label', label ?? null);
      syncStringAttribute(el, 'hint', hint ?? description ?? null);
      syncSharedStringAttribute(el, 'error', error === undefined ? undefined : error || null);
    }, [
      value,
      defaultValue,
      open,
      defaultOpen,
      min,
      max,
      locale,
      translations,
      weekStart,
      size,
      bare,
      shape,
      variant,
      step,
      autoNormalize,
      allowPartial,
      disabled,
      readOnly,
      required,
      name,
      closeOnSelect,
      clearable,
      mode,
      showFooter,
      label,
      hint,
      description,
      error
    ]);

    return createUIElement('ui-date-range-time-picker', { ref, ...rest }, children);
  }
);

DateRangeTimePicker.displayName = 'DateRangeTimePicker';

export default DateRangeTimePicker;
