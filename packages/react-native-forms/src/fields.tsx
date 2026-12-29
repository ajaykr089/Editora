import { memo, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, I18nManager, Pressable, Text, TextInput, View, type InputHandle } from 'react-native';
import { useField, useFormContext } from './context';
import { readNumber, writeNumber } from './numbers';
import { bold, Button, Mark, nameOf, Picture, Rating, Slider, small, spoken, words, type Part } from './parts';
import { Files, Scan, Sign, Where } from './capture';
import { DateInput, inOrder, Menu, TimeInput } from './pickers';
import type { Field } from './types';

const MANY = 8;
const isMenu = (field: Field) => (field.type === 'choice' || field.type === 'choices') && (field.menu ?? (field.options?.length ?? Infinity) > MANY);
/** Their label is read together with them, so it is not read twice. */
const SAYS_ITS_LABEL = ['text', 'number', 'date', 'time', 'slider', 'rating', 'yesno', 'choice', 'choices'];

function Inside(part: Part) {
  const { field } = part.state;
  switch (field.type) {
    case 'text': return field.scan && !part.state.readOnly ? <><Typed {...part} /><Scan {...part} /></> : <Typed {...part} />;
    case 'number': return <Typed {...part} />;
    case 'photo': case 'file': return <Files {...part} />;
    case 'signature': return <Sign {...part} />;
    case 'location': return <Where {...part} />;
    case 'yesno': return <Options {...part} />;
    case 'choice': case 'choices': return <>{isMenu(field) ? <Menu {...part} /> : part.state.options ? <Options {...part} /> : null}<Loading {...part} /></>;
    case 'date': return <DateInput {...part} />;
    case 'time': return <TimeInput {...part} />;
    case 'rating': return <Rating {...part} />;
    case 'slider': return <Slider {...part} />;
    case 'list': return <Rows {...part} />;
    case 'picture': return <Picture {...part} />;
    case 'note': return field.text ? <Text style={words(part.form.look)}>{field.text}</Text> : null;
    default: return <Result {...part} />;
  }
}

/** One field with its label and error. Takes no room while it is hidden. */
export const FieldView = memo(function FieldView({ id }: { id: string }) {
  const form = useFormContext();
  const state = useField(id);
  if (!state.visible) return null;
  const { look } = form;
  const { field, error, required } = state;
  const own = form.renderField?.({ state, set: (value, unreadable) => form.engine.set(id, value, unreadable), leave: () => form.engine.leave(id) });
  return (
    <View testID={`field-${id}`} collapsable={false} ref={(view: unknown) => form.place(id, view)} style={{ paddingBottom: 20, gap: 6 }}>
      {field.type === 'result' || (!field.label && (field.type === 'note' || field.type === 'picture')) ? null : (
        <Text
          style={bold(look, { color: look.colors.text, fontSize: look.fontSize + (field.type === 'note' ? 2 : 0) })}
          accessibilityRole={field.type === 'note' ? 'header' : undefined}
          accessible={!SAYS_ITS_LABEL.includes(field.type)}
          importantForAccessibility={SAYS_ITS_LABEL.includes(field.type) ? 'no' : 'auto'}
        >
          {nameOf(state)}
          {required ? <Text style={{ color: look.colors.dangerText }}> *</Text> : null}
        </Text>
      )}
      {field.hint ? <Text style={small(look)}>{field.hint}</Text> : null}
      {own !== undefined ? own : <Inside state={state} form={form} />}
      {error && !(field.type === 'signature' && own === undefined && form.device().signature) ? <Text testID={`error-${id}`} accessibilityLiveRegion="polite" style={small(look, { color: look.colors.dangerText })}>{error}</Text> : null}
    </View>
  );
});

/**
 * The phone keeps the text while someone types, and nothing is written back to it. So a busy app cannot lose or swap
 * letters. Only a value from elsewhere draws the field anew.
 */
function Typed({ state, form }: Part) {
  const { id, field, error, readOnly } = state;
  const { look, engine, point } = form;
  const number = field.type === 'number';
  const write = (value: unknown) => (number ? writeNumber(value, point) : (value as string | undefined) ?? '');
  const typed = useRef<unknown>(state.value);
  const version = useRef(0);
  const first = useRef<string | null>(null);
  const input = useRef<InputHandle | null>(null);
  const [active, setActive] = useState(false);
  if (typed.current !== state.value) {
    typed.current = state.value;
    version.current++;
    first.current = null;
  }
  // Must stay the same while someone types: React Native hands a new default text to the phone too.
  first.current ??= state.typed ?? write(state.value);
  useEffect(() => form.join(id, { focus: () => input.current?.focus() }), [form, id]);
  const change = (text: string) => {
    if (!number) {
      typed.current = text || undefined;
      return engine.set(id, text);
    }
    const value = readNumber(text, point);
    typed.current = value ?? undefined;
    engine.set(id, value ?? undefined, value === null ? form.notNumber : undefined, value === null ? text : undefined);
  };
  const long = field.type === 'text' && field.long;
  const format = field.type === 'text' ? field.format : undefined;
  return (
    <TextInput
      // A new one, so that the phone takes the new text. Keeps the keyboard if it was open here.
      key={version.current}
      ref={input}
      testID={`input-${id}`}
      autoFocus={version.current > 0 && active}
      defaultValue={first.current}
      onChangeText={change}
      onFocus={() => { setActive(true); form.focused(id); }}
      onBlur={() => { setActive(false); engine.leave(id); form.left(id); }}
      onSubmitEditing={long ? undefined : () => form.next(id)}
      submitBehavior={long ? 'newline' : 'submit'}
      returnKeyType={long ? 'default' : 'next'}
      editable={!readOnly}
      multiline={long}
      placeholder={'placeholder' in field ? field.placeholder : undefined}
      placeholderTextColor={look.colors.mutedText}
      keyboardType={number ? (field.decimals === 0 && (field.min ?? -1) >= 0 ? 'number-pad' : (field.min ?? -1) >= 0 ? 'decimal-pad' : 'numbers-and-punctuation') : format === 'email' ? 'email-address' : format === 'url' ? 'url' : format === 'phone' ? 'phone-pad' : 'default'}
      autoCapitalize={format ? 'none' : 'sentences'}
      autoCorrect={!format}
      accessibilityLabel={spoken(state, form)}
      accessibilityHint={error ?? field.hint}
      style={[
        { borderWidth: 1, borderRadius: look.radius, paddingHorizontal: 12, paddingVertical: 11, minHeight: long ? 96 : 48, fontSize: look.fontSize, textAlign: I18nManager.isRTL ? 'right' : 'left', textAlignVertical: long ? 'top' : 'center', color: look.colors.text, backgroundColor: readOnly ? look.colors.pressed : look.colors.surface, borderColor: error ? look.colors.dangerText : active ? look.colors.primaryText : look.colors.fieldBorder },
        look.font,
      ]}
    />
  );
}

function Options({ state, form }: Part) {
  const { id, field, readOnly, value } = state;
  const { look, engine, labels } = form;
  const several = field.type === 'choices';
  const chosen = several ? ((value as unknown[] | undefined) ?? []) : [value];
  const full = field.type === 'choices' && field.maxChoices !== undefined && chosen.length >= field.maxChoices;
  const options = field.type === 'yesno' ? [{ value: true, label: labels.yes }, { value: false, label: labels.no }] : state.options ?? [];
  return (
    <View accessibilityRole={several ? undefined : 'radiogroup'} accessibilityLabel={spoken(state, form)} style={{ gap: 8, flexDirection: field.type === 'yesno' ? 'row' : 'column' }}>
      {options.map((option) => {
        const on = chosen.includes(option.value);
        const off = readOnly || (!on && full);
        return (
          <Pressable
            key={String(option.value)}
            testID={`${id}-${option.value}`}
            accessibilityRole={several ? 'checkbox' : 'radio'}
            accessibilityLabel={option.label}
            accessibilityState={{ checked: on, disabled: off }}
            disabled={off}
            // A second press takes the answer away again, unless there has to be one.
            onPress={() => {
              if (several) engine.set(id, on ? chosen.filter((one) => one !== option.value) : inOrder([...chosen, option.value], state.options ?? []));
              else engine.set(id, on && !state.required ? undefined : option.value);
              // Of several, the first press is not the end: "at least two" would be an error at once.
              if (!several || on) engine.leave(id);
            }}
            style={({ pressed }) => ({ flex: field.type === 'yesno' ? 1 : undefined, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: look.radius, paddingHorizontal: 12, paddingVertical: 10, borderColor: on ? look.colors.primaryText : state.error ? look.colors.dangerText : look.colors.fieldBorder, backgroundColor: on ? look.colors.chosen : pressed || off ? look.colors.pressed : look.colors.surface })}
          >
            <Mark look={look} on={on} several={several} />
            <Text style={words(look, { flexShrink: 1 })}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Says why there are no options yet. */
function Loading({ state, form }: Part) {
  const { id, optionsState, optionsNeed } = state;
  const { look, labels } = form;
  if (!optionsState) return null;
  const failed = optionsState === 'failed';
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
      {optionsState === 'loading' ? <ActivityIndicator size="small" color={look.colors.mutedText} /> : null}
      <Text testID={`options-${id}`} accessibilityLiveRegion="polite" style={small(look, { flexShrink: 1, color: failed ? look.colors.dangerText : look.colors.mutedText })}>{failed ? labels.optionsFailed : optionsState === 'loading' ? labels.loadingOptions : labels.answerFirst(optionsNeed!)}</Text>
      {failed ? <Button look={look} testID={`reload-${id}`} label={labels.tryAgain} spoken={spoken(state, form, labels.tryAgain)} onPress={() => form.reload(id)} /> : null}
    </View>
  );
}

function Rows({ state, form }: Part) {
  const { id, field, rows = [], readOnly } = state;
  const { look, engine, labels } = form;
  const most = field.type === 'list' ? field.maxRows : undefined;
  return (
    <View style={{ gap: 12 }}>
      {rows.map((key, index) => (
        <View key={key} testID={`${id}-row-${index}`} style={{ borderWidth: 1, borderColor: look.colors.border, borderRadius: look.radius, padding: 12 }}>
          {engine.fieldsOf(id, key).map((one) => <FieldView key={one} id={one} />)}
          {readOnly ? null : <View style={{ alignItems: 'flex-start' }}><Button look={look} danger testID={`${id}-remove-${index}`} label={labels.remove} spoken={`${labels.remove}, ${labels.row(nameOf(state), index + 1)}`} onPress={() => engine.removeRow(id, key)} /></View>}
        </View>
      ))}
      {readOnly || (most !== undefined && rows.length >= most) ? null : <View style={{ alignItems: 'flex-start' }}><Button look={look} testID={`${id}-add`} label={`+ ${labels.add}`} spoken={`${labels.add}, ${nameOf(state)}`} onPress={() => engine.addRow(id)} /></View>}
    </View>
  );
}

function Result({ state, form: { look, point } }: Part) {
  return (
    <View accessible style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Text style={bold(look, { flexShrink: 1, color: look.colors.text, fontSize: look.fontSize })}>{nameOf(state)}</Text>
      <Text testID={`result-${state.id}`} style={bold(look, { color: look.colors.text, fontSize: look.fontSize })}>{writeNumber(state.value, point) || '–'}</Text>
    </View>
  );
}
