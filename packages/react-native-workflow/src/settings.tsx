import { Component, forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ForwardedRef, type ReactNode } from 'react';
import { AccessibilityInfo, BackHandler, Keyboard, Platform, Pressable, ScrollView, Switch, TextInput, useColorScheme, View } from 'react-native';
import { atStart, fieldAlign } from './card';
import { caretIn, hasErrorHandling, openValue, putValue, readNumber, settingOf, type SelectField, type WorkflowKnownValue } from './fields';
import { fill, LABELS } from './labels';
import { plain } from './palette';
import { Button } from './sheet';
import { useIsLow } from './low';
import { Text } from './text';
import { themeOf, type WorkflowTheme, type WorkflowThemeProp } from './theme';
import type { WorkflowErrorHandling, WorkflowField, WorkflowFieldOption, WorkflowFieldProps } from './types';
import type { Workflow } from './workflow';

type OneField = WorkflowFieldProps['field'];
export interface WorkflowSettingsProps {
  /** What `useWorkflow` gives. */
  workflow: Workflow;
  /** The id of the step. */
  step: string;
  theme?: WorkflowThemeProp;
  /** Draws a setting in your own way. Give `undefined` for those that stay as they are. */
  renderField?: (props: WorkflowFieldProps) => ReactNode | undefined;
}
export interface WorkflowSettingsRef {
  /** Leaves a list of choices. `false` when none is open. */
  back(): boolean;
}

/** A list to choose from, over the settings. */
interface Choice {
  title: string;
  /** What to say when there is nothing. */
  empty: string;
  groups: [name: string, items: (WorkflowFieldOption & { more?: string })[]][];
  /** Left out: nothing is chosen in it, as for values to insert. */
  value?: string;
  onPick: (value: string) => void;
}
type Choose = (key: string, make: () => Choice) => void;

const focusOn = (view: unknown) => {
  if (view) AccessibilityInfo.sendAccessibilityEvent(view, 'focus');
};
const box = (theme: WorkflowTheme, mark?: string) => ({ minHeight: 48, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: mark ?? theme.border, backgroundColor: theme.canvas });
const textLook = (theme: WorkflowTheme) => ({ fontSize: 16, color: theme.text });

/** An own component that fails takes nothing else with it. */
class Safe extends Component<{ children: ReactNode; other: ReactNode }, { isBroken: boolean }> {
  state = { isBroken: false };
  static getDerivedStateFromError = () => ({ isBroken: true });
  render() {
    return this.state.isBroken ? this.props.other : this.props.children;
  }
}

interface ControlProps {
  label: string;
  hint?: string;
  /** The color of what is wrong with it. */
  mark?: string;
  isOff: boolean;
  /** The keyboard leaves little room. */
  isLow?: boolean;
  theme: WorkflowTheme;
}
interface WriteProps<T> extends ControlProps {
  /** What is kept, and what is shown when nothing is. */
  value: T | undefined;
  other: T | undefined;
  read: (text: string) => T | undefined;
  onChange: (value: T | undefined) => void;
  placeholder?: string;
  isLong?: boolean;
  keyboard?: string;
  /** For `{{ values }}`: those that match what is written, the nearest first. */
  values?: readonly WorkflowKnownValue[];
  words: Workflow['canvasProps']['labels'];
  onFocus: () => void;
  choose: Choose;
  id: string;
}
const madeBy = ({ from, type }: WorkflowKnownValue) => [from, type].filter(Boolean).join(' · ');
const aboutValue = (one: WorkflowKnownValue) => [one.name, madeBy(one)].filter(Boolean).join(', ');
/** How many are shown under a field, which has the keyboard below it. */
const SHOWN = 4;

function Write<T extends string | number>({ label, hint, mark, isOff, isLow, theme, value, other, read, onChange, placeholder, isLong, keyboard, values, words: own, onFocus, choose, id }: WriteProps<T>) {
  const words = { ...LABELS, ...own };
  const [text, setText] = useState(() => String(value ?? other ?? ''));
  // What was written stays as it is ("1.", "007") as long as it means what is kept; an undo shows what is kept now.
  const shown = Object.is(read(text), value) ? text : String(value ?? other ?? '');
  const input = useRef<any>(null);
  const [caret, setCaret] = useState({ start: shown.length, end: shown.length });
  const [isHere, setHere] = useState(false);
  const goTo = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (goTo.current === null) return;
    const to = goTo.current;
    goTo.current = null;
    input.current?.focus();
    // After the text has reached the phone.
    requestAnimationFrame(() => input.current?.setSelection?.(to, to));
  });
  const write = (next: string) => {
    setText(next);
    onChange(read(next));
  };
  const open = values && isHere && !isOff && caret.start === caret.end ? openValue(shown, caret.end) : null;
  const found = open ? values!.filter(({ name }) => name.toLowerCase().includes(open.search)) : [];
  const count = found.length;
  useEffect(() => {
    if (count) AccessibilityInfo.announceForAccessibility(fill(words.suggestionCount, { count }));
  }, [count]);
  const put = (at: { start: number; end: number }, name: string) => {
    const made = putValue(shown, at, name);
    goTo.current = made.caret;
    setCaret({ start: made.caret, end: made.caret });
    write(made.text);
  };
  return (
    <>
      <TextInput
        disableFullscreenUI
        ref={input}
        accessibilityLabel={label}
        accessibilityHint={hint}
        editable={!isOff}
        multiline={isLong}
        keyboardType={keyboard}
        placeholder={placeholder}
        placeholderTextColor={theme.muted}
        textAlign={fieldAlign()}
        value={shown}
        onChangeText={(next: string) => {
          const end = caretIn(shown, next, caret.end);
          setCaret({ start: end, end });
          write(next);
        }}
        onSelectionChange={({ nativeEvent: { selection } }: { nativeEvent: { selection: { start: number; end: number } } }) => setCaret(selection)}
        onFocus={() => {
          setHere(true);
          onFocus();
        }}
        onBlur={() => setHere(false)}
        style={{ ...box(theme, mark), ...textLook(theme), flex: keyboard ? 1 : undefined, ...(isLong && { minHeight: isLow ? 48 : 96, maxHeight: isLow ? 72 : 200, textAlignVertical: 'top' }), opacity: isOff ? 0.7 : 1 }}
      />
      {count && isLow ? (
        <ScrollView horizontal accessibilityLabel={words.valueSuggestions} keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {found.map((one) => (
            <Pressable
              key={one.name}
              accessibilityRole="button"
              accessibilityLabel={aboutValue(one)}
              onPress={() => put(open!, one.name)}
              style={({ pressed }: { pressed: boolean }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.border, opacity: pressed ? 0.6 : 1 })}
            >
              <Text maxFontSizeMultiplier={1.8} style={{ fontSize: 15, color: theme.text }}>{one.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {count && !isLow ? (
        <View accessibilityLabel={words.valueSuggestions} style={{ borderRadius: 12, borderWidth: 1, borderColor: theme.border, overflow: 'hidden' }}>
          {found.slice(0, SHOWN).map((one) => (
            <Row key={one.name} title={one.name} more={madeBy(one)} theme={theme} onPress={() => put(open!, one.name)} />
          ))}
          {count > SHOWN ? <Text style={{ ...atStart(), padding: 12, fontSize: 13, color: theme.muted }}>{fill(words.moreSuggestions, { count: count - SHOWN })}</Text> : null}
        </View>
      ) : null}
      {values?.length && !isOff && !count ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${words.insertValue}`}
          onPress={() =>
            choose(`${id}+`, () => ({
              title: words.insertValue,
              empty: words.noUpstream,
              groups: byStep(values),
              onPick: (name) => put(open ?? caret, name),
            }))
          }
          style={({ pressed }: { pressed: boolean }) => ({ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
        >
          <Text style={{ fontSize: 15, fontWeight: '600', color: theme.accent }}>{`+ ${words.insertValue}`}</Text>
        </Pressable>
      ) : null}
    </>
  );
}

const byStep = (values: readonly WorkflowKnownValue[]): Choice['groups'] => {
  const groups = new Map<string, Choice['groups'][number]>();
  for (const { name, type, from, nodeId = '' } of values) {
    if (!groups.has(nodeId)) groups.set(nodeId, [nodeId && from, []]);
    groups.get(nodeId)![1].push({ value: name, label: name, more: nodeId ? type : [from, type].filter(Boolean).join(' · ') });
  }
  return [...groups.values()];
};

function Row({ title, more, isOn, theme, onPress }: { title: string; more?: string; isOn?: boolean; theme: WorkflowTheme; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole={isOn === undefined ? 'button' : 'radio'}
      accessibilityState={isOn === undefined ? undefined : { checked: isOn }}
      accessibilityLabel={[title, more].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }: { pressed: boolean }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: pressed ? theme.canvas : 'transparent' })}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ ...atStart(), ...textLook(theme), fontWeight: isOn ? '700' : '400' }}>{title}</Text>
        {more ? <Text style={{ ...atStart(), fontSize: 13, color: theme.muted }}>{more}</Text> : null}
      </View>
      {isOn ? <Text style={{ fontSize: 18, fontWeight: '700', color: theme.accent }}>✓</Text> : null}
    </Pressable>
  );
}

/** The list of a `Choice`. */
function Choices({ title, empty, groups, value, onPick, onBack, theme, words }: Choice & { onBack: () => void; theme: WorkflowTheme; words: typeof LABELS }) {
  const [search, setSearch] = useState('');
  const head = useRef<any>(null);
  const isLow = useIsLow();
  useEffect(() => focusOn(head.current), []);
  const isLong = groups.reduce((sum, [, items]) => sum + items.length, 0) > 8;
  const part = plain(search.trim());
  const found = groups.map(([name, items]) => [name, items.filter(({ label, more = '' }) => plain(`${label} ${more} ${name}`).includes(part))] as const).filter(([, items]) => items.length);
  return (
    <View style={{ flexShrink: 1 }}>
      <View style={{ flexDirection: isLow ? 'row' : 'column', gap: 8, paddingHorizontal: 16, paddingTop: isLow ? 4 : 0, paddingBottom: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Button title={words.back} onPress={onBack} theme={theme} />
          {isLow ? null : (
            <Text ref={head} accessibilityRole="header" style={{ ...atStart(), flex: 1, fontSize: 16, fontWeight: '700', color: theme.text }}>
              {title}
            </Text>
          )}
        </View>
        {isLong ? (
          <TextInput
            disableFullscreenUI
            accessibilityLabel={words.searchOptions}
            placeholder={words.searchOptions}
            placeholderTextColor={theme.muted}
            value={search}
            onChangeText={setSearch}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="while-editing"
            textAlign={fieldAlign()}
            style={{ ...box(theme), ...textLook(theme), flexGrow: isLow ? 1 : 0 }}
          />
        ) : null}
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 16 }}>
        {found.length ? null : <Text accessibilityLiveRegion="polite" style={{ ...atStart(), padding: 16, fontSize: 15, color: theme.muted }}>{empty}</Text>}
        {found.map(([name, items], at) => (
          <View key={at}>
            {name ? <Heading title={name} theme={theme} style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 }} /> : null}
            {items.map((item) => (
              <Row key={item.value} title={item.label} more={item.more} isOn={value === undefined ? undefined : item.value === value} theme={theme} onPress={() => onPick(item.value)} />
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
const Heading = ({ title, theme, style }: { title: string; theme: WorkflowTheme; style?: object }) => (
  <Text accessibilityRole="header" style={{ ...atStart(), fontSize: 13, fontWeight: '700', color: theme.muted, ...style }}>
    {title}
  </Text>
);

/** Looks like a field, opens a list. */
const Opener = forwardRef(function Opener({ label, text, isEmpty, hint, mark, isOff, theme, onPress, isBusy }: ControlProps & { text: string; isEmpty: boolean; onPress: () => void; isBusy?: boolean }, ref: ForwardedRef<any>) {
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${text}`}
      accessibilityHint={hint}
      accessibilityState={{ disabled: isOff, busy: !!isBusy }}
      disabled={isOff}
      onPress={onPress}
      style={({ pressed }: { pressed: boolean }) => ({ ...box(theme, mark), flexDirection: 'row', alignItems: 'center', gap: 8, opacity: isOff || pressed ? 0.7 : 1 })}
    >
      <Text style={{ ...atStart(), ...textLook(theme), flex: 1, ...(isEmpty && { color: theme.muted }) }}>{text}</Text>
      {isOff ? null : <Text style={{ fontSize: 14, color: theme.muted }}>▾</Text>}
    </Pressable>
  );
});

function Toggle({ label, isOn, hint, isOff, theme, onChange }: ControlProps & { isOn: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: isOn, disabled: isOff }}
      disabled={isOff}
      onPress={() => onChange(!isOn)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}
    >
      <Text style={{ ...atStart(), ...textLook(theme), flex: 1 }}>{label}</Text>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Switch value={isOn} disabled={isOff} trackColor={{ true: theme.accent, false: theme.border }} thumbColor="#ffffff" ios_backgroundColor={theme.border} />
      </View>
    </Pressable>
  );
}

/** Wait before asking again while somebody writes in the setting that the options depend on. */
const PAUSE = 300;
function Select({ opener, workflow, step, field, choose, words, ...control }: ControlProps & { opener: (view: unknown) => void; workflow: Workflow; step: string; field: SelectField; choose: Choose; words: typeof LABELS }) {
  const { status, options } = workflow.optionsFor(step, field.key);
  const node = workflow.graph.nodes.find(({ id }) => id === step)!;
  const depends = JSON.stringify((field.dependsOn ?? []).map((key) => node.config?.[key] ?? null));
  const first = useRef(depends);
  useEffect(() => {
    if (status !== 'idle') return;
    if (first.current === depends) return workflow.loadOptions(step, field.key);
    first.current = '';
    const timer = setTimeout(() => workflow.loadOptions(step, field.key), PAUSE);
    return () => clearTimeout(timer);
  }, [status, depends]);
  useEffect(() => {
    if (status === 'error') AccessibilityInfo.announceForAccessibility(`${field.label}: ${words.optionsFailed}`);
  }, [status]);
  const stored = settingOf(node, field.key, field.default);
  const value = stored === undefined || stored === null ? '' : String(stored);
  const known = options.find((option) => option.value === value);
  const isBusy = status === 'loading' || status === 'idle';
  const live = () => {
    const now = workflow.optionsFor(step, field.key);
    const all = !value || now.options.some((option) => option.value === value) ? now.options : [{ value, label: value }, ...now.options];
    return { title: field.label, empty: now.status === 'loading' ? words.loadingOptions : words.noOptions, groups: [['', all]] as Choice['groups'], value, onPick: (next: string) => workflow.setConfig(step, field.key, next) };
  };
  return (
    <>
      <Opener ref={opener} {...control} isBusy={isBusy} isEmpty={!value} text={known?.label ?? (value || (isBusy ? words.loadingOptions : '—'))} onPress={() => choose(field.key, live)} />
      {isBusy && value ? <Text accessibilityLiveRegion="polite" style={{ ...atStart(), fontSize: 13, color: control.theme.muted }}>{words.loadingOptions}</Text> : null}
      {status === 'error' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <Text style={{ ...atStart(), flexShrink: 1, fontSize: 14, color: control.theme.danger }}>{words.optionsFailed}</Text>
          <Button title={words.retry} theme={control.theme} onPress={() => workflow.loadOptions(step, field.key)} />
        </View>
      ) : null}
    </>
  );
}

/** All that can be set in a step: its name, its settings, and what happens when it fails. */
export const WorkflowSettings = forwardRef(function WorkflowSettings({ workflow, step, theme: look, renderField }: WorkflowSettingsProps, ref: ForwardedRef<WorkflowSettingsRef>) {
  const theme = themeOf(look, useColorScheme());
  const { graph, issues, canvasProps, expressions } = workflow;
  const { stepTypes, labels, readOnly: isOff = false, errorHandling = false } = canvasProps;
  const words = { ...LABELS, ...labels };
  const node = graph.nodes.find(({ id }) => id === step);
  const type = stepTypes?.find((one) => one.type === node?.type);
  const values = useMemo(() => workflow.valuesFor(step), [graph, step, stepTypes]);

  const [open, setOpen] = useState<{ key: string; make: () => Choice } | null>(null);
  const openers = useRef(new Map<string, unknown>());
  const choose: Choose = (key, make) => setOpen({ key, make });
  const back = () => {
    if (!open) return false;
    setOpen(null);
    // The list is gone by then.
    const { key } = open;
    setTimeout(() => focusOn(openers.current.get(key)), 100);
    return true;
  };
  useImperativeHandle(ref, () => ({ back }));
  useEffect(() => {
    if (!open) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', back);
    return () => listener.remove();
  }, [open]);

  // The field that is written in stays above the keyboard.
  const isLow = useIsLow();
  const scroller = useRef<any>(null);
  const seen = useRef({ top: 0, height: 0, whole: undefined as number | undefined, at: '', rows: new Map<string, { y: number; height: number }>(), names: new Map<string, number>() }).current;
  const reveal = () => {
    const row = seen.rows.get(seen.at);
    if (!row || !seen.height) return;
    const end = row.y + row.height + 12;
    // With little room, the name of the field may go, never the field.
    const first = isLow ? row.y + (seen.names.get(seen.at) ?? 0) : row.y - 8;
    const top = Math.max(0, Math.min(first, Math.max(seen.top, end - seen.height)));
    if (Math.abs(top - seen.top) > 1) scroller.current?.scrollTo({ y: top, animated: true });
  };

  const revealNow = useRef(reveal);
  revealNow.current = reveal;
  useEffect(() => {
    // An iPhone drops a scroll while the keyboard is on its way.
    const listener = Keyboard.addListener('keyboardDidShow', () => revealNow.current());
    return () => listener.remove();
  }, []);

  if (!node) return null;
  const own = issues.filter(({ nodeId }) => nodeId === step);
  const drawn = new Set<string>();
  const row = (key: string, content: (problem?: string) => ReactNode, { label, help }: { label?: string; help?: string } = {}) => {
    drawn.add(key);
    const issue = own.find((one) => one.key === key);
    const note = issue?.message ?? help;
    return (
      <View
        key={key}
        style={{ gap: 6 }}
        onLayout={({ nativeEvent: { layout } }: { nativeEvent: { layout: { y: number; height: number } } }) => {
          const before = seen.rows.get(key);
          seen.rows.set(key, layout);
          if (seen.at === key && before && layout.height > before.height) reveal();
        }}
      >
        {label ? <Text onLayout={({ nativeEvent: { layout } }: { nativeEvent: { layout: { height: number } } }) => void seen.names.set(key, layout.height)} accessible={false} importantForAccessibility="no" style={{ ...atStart(), fontSize: 14, fontWeight: '600', color: theme.text }}>{label}</Text> : null}
        {content(issue?.message)}
        {note ? <Text testID={`workflow-note-${key}`} style={{ ...atStart(), fontSize: 13, color: !issue ? theme.muted : issue.severity === 'warning' ? theme.warning : theme.danger }}>{note}</Text> : null}
      </View>
    );
  };
  const onFocus = (key: string) => () => {
    seen.at = key;
    reveal();
  };
  const control = (label: string, problem?: string, help?: string): ControlProps => ({ label, hint: problem ?? help, mark: problem === undefined ? undefined : own.some(({ message, severity }) => message === problem && severity === 'warning') ? theme.warning : theme.danger, isOff, isLow, theme });
  const refOf = (key: string) => (view: unknown) => void openers.current.set(key, view);

  const number = (key: string, field: { label: string; min?: number; max?: number; step?: number }, value: unknown, other: number | undefined, onChange: (value: number | undefined) => void, problem?: string, help?: string) => {
    const { label, min, max, step: by = 1 } = field;
    const now = typeof value === 'number' ? value : value === undefined ? other : readNumber(String(value));
    const go = (to: number) => onChange(Number(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, to)).toPrecision(12)));
    const small = (sign: string, word: string, to: number, isEnd: boolean) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={fill(word, { field: label })}
        accessibilityState={{ disabled: isEnd }}
        disabled={isEnd}
        onPress={() => go(to)}
        style={({ pressed }: { pressed: boolean }) => ({ width: 48, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: theme.border, alignItems: 'center', justifyContent: 'center', opacity: isEnd ? 0.4 : pressed ? 0.6 : 1 })}
      >
        <Text maxFontSizeMultiplier={1.8} style={{ fontSize: 20, color: theme.text }}>{sign}</Text>
      </Pressable>
    );
    const isWhole = Number.isInteger(by) && Number.isInteger(min ?? 0);
    const keyboard = min === undefined || min < 0 ? (Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric') : isWhole ? 'number-pad' : 'decimal-pad';
    return (
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Write<number> {...control(label, problem, help)} id={key} words={labels} value={value as number | undefined} other={other} read={readNumber} onChange={onChange} keyboard={keyboard} onFocus={onFocus(key)} choose={choose} />
        {isOff ? null : small('−', words.less, (now ?? min ?? 0) - (now === undefined ? 0 : by), now !== undefined && min !== undefined && now <= min)}
        {isOff ? null : small('+', words.more, (now ?? min ?? 0) + (now === undefined ? 0 : by), now !== undefined && max !== undefined && now >= max)}
      </View>
    );
  };

  const draw = (field: OneField) => {
    const { key, label, help: ownHelp } = field;
    const stored = node.config?.[key];
    const value = settingOf(node, key, field.default);
    const set = (next: unknown) => workflow.setConfig(step, key, next);
    const isText = field.kind === 'text' || field.kind === 'textarea';
    const hasValues = isText && (field.expressions ?? expressions);
    const help = ownHelp ?? (hasValues && !isOff ? words.expressionHint : undefined);
    const more = (problem?: string): WorkflowFieldProps => ({ node, config: node.config ?? {}, graph, field, value, setValue: set, readOnly: isOff, label, problem, help, theme });
    const drawnByApp = renderField?.(more(own.find((one) => one.key === key)?.message));
    const broken = <Text style={{ ...atStart(), fontSize: 15, color: theme.muted }}>{words.cannotShow}</Text>;
    if (drawnByApp !== undefined) return row(key, () => <Safe other={broken}>{drawnByApp}</Safe>, { label, help });
    if (field.kind === 'switch') return row(key, (problem) => <Toggle {...control(label, problem, help)} isOn={!!value} onChange={set} />, { help });
    return row(
      key,
      (problem) => {
        if (field.kind === 'custom') {
          const Own = field.component;
          return Own ? <Safe other={broken}><Own {...more(problem)} /></Safe> : broken;
        }
        if (field.kind === 'select') return <Select opener={refOf(key)} {...control(label, problem, help)} workflow={workflow} step={step} field={field} choose={choose} words={words} />;
        if (field.kind === 'reference')
          return (
            <Opener
              ref={refOf(key)}
              {...control(label, problem, help)}
              isEmpty={!value}
              text={value ? String(value) : field.placeholder ?? '—'}
              onPress={() => choose(key, () => ({ title: label, empty: words.noUpstream, groups: byStep(values.filter(({ nodeId }) => nodeId)), value: String(value ?? ''), onPick: set }))}
            />
          );
        if (field.kind === 'number') return number(key, field, stored, field.default, set, problem, help);
        return (
          <Write<string>
            {...control(label, problem, help)}
            id={key}
            words={labels}
            value={stored as string | undefined}
            other={field.default}
            read={(text) => text}
            onChange={set}
            placeholder={field.placeholder}
            isLong={field.kind === 'textarea'}
            values={hasValues ? values : undefined}
            onFocus={onFocus(key)}
            choose={choose}
          />
        );
      },
      { label, help },
    );
  };

  const title = type?.label ?? node.type;
  const fields = (type?.fields ?? []).flatMap((field: WorkflowField): ReactNode[] =>
    field.kind !== 'switches'
      ? [draw(field)]
      : [
          <Heading key={`+${field.label}`} title={field.label} theme={theme} />,
          ...field.items.map((item) => row(item.key, (problem) => <Toggle {...control(item.label, problem)} isOn={!!settingOf(node, item.key, item.default ?? false)} onChange={(isOn) => workflow.setConfig(step, item.key, isOn)} />)),
        ],
  );
  const failing: ReactNode[] = [];
  if (hasErrorHandling(type, errorHandling)) {
    const { retries, retryDelay, then = 'stop' } = node.onError ?? {};
    const set = (change: Partial<WorkflowErrorHandling>) => workflow.setErrorHandling(step, change);
    const ways: WorkflowFieldOption[] = [
      { value: 'stop', label: words.thenStop },
      { value: 'continue', label: words.thenContinue },
      ...(type?.kind === 'condition' ? [] : [{ value: 'branch', label: words.thenBranch }]),
    ];
    const way = ways.find(({ value }) => value === then) ?? ways[0];
    failing.push(
      <Heading key="+fails" title={words.whenFails} theme={theme} />,
      row('onError.retries', (problem) => number('onError.retries', { label: words.retries, min: 0, max: 10 }, retries, 0, (value) => set({ retries: value }), problem), { label: words.retries }),
      retries ? row('onError.retryDelay', (problem) => number('onError.retryDelay', { label: words.retryDelay, min: 0, max: 3600 }, retryDelay, 5, (value) => set({ retryDelay: value }), problem), { label: words.retryDelay }) : null,
      row(
        'onError.then',
        (problem) => (
          <Opener
            ref={refOf('onError.then')}
            {...control(words.thenLabel, problem)}
            isEmpty={false}
            text={way.label}
            onPress={() => choose('onError.then', () => ({ title: words.thenLabel, empty: '', groups: [['', ways]], value: way.value, onPick: (value) => set({ then: value as WorkflowErrorHandling['then'] }) }))}
          />
        ),
        { label: words.thenLabel },
      ),
    );
  }
  const name = row(
    '+name',
    () => (
      <Write<string>
        {...control(words.stepName)}
        id="+name"
        words={labels}
        value={node.label}
        other={title}
        read={(text) => (!text.trim() || text === title ? undefined : text)}
        onChange={(label) => workflow.updateStep(step, { label })}
        placeholder={title}
        onFocus={onFocus('+name')}
        choose={choose}
      />
    ),
    { label: words.stepName },
  );
  const general = own.filter(({ key }) => key === undefined || !drawn.has(key));
  // Made again in each render, so options that come late are in it.
  const choice = open?.make();
  return (
    <View
      // A list in place of the form is as high, so the sheet does not jump.
      onLayout={({ nativeEvent: { layout } }: { nativeEvent: { layout: { height: number } } }) => void (choice || isLow || (seen.whole = layout.height))}
      style={{ flexShrink: 1, ...(choice && { height: seen.whole }) }}
    >
      <ScrollView
        ref={scroller}
        testID="workflow-settings"
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScroll={({ nativeEvent: { contentOffset } }: { nativeEvent: { contentOffset: { y: number } } }) => void (seen.top = contentOffset.y)}
        onLayout={({ nativeEvent: { layout } }: { nativeEvent: { layout: { height: number } } }) => {
          const isLess = layout.height < seen.height;
          seen.height = layout.height;
          if (isLess) reveal();
        }}
        // What is under the list stays as it is, with its place.
        style={{ flexShrink: 1, display: choice ? 'none' : 'flex' }}
        contentContainerStyle={{ gap: 16, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 24 }}
      >
        {general.map(({ message, severity }, at) => (
          <Text key={at} style={{ ...atStart(), fontSize: 14, color: severity === 'warning' ? theme.warning : theme.danger }}>{message}</Text>
        ))}
        {node.disabled ? (
          <View style={{ gap: 8, padding: 12, borderRadius: 12, backgroundColor: theme.canvas }}>
            <Text style={{ ...atStart(), fontSize: 14, color: theme.text }}>{words.turnedOffHint}</Text>
            {isOff ? null : <Button title={words.turnOn} theme={theme} onPress={() => workflow.setDisabled(false, [step])} />}
          </View>
        ) : null}
        {name}
        {fields.length || !type?.description ? null : <Text style={{ ...atStart(), fontSize: 15, color: theme.muted }}>{type.description}</Text>}
        {fields}
        {type?.outputs?.length ? (
          <View style={{ gap: 6 }}>
            <Heading title={words.outputs} theme={theme} />
            {type.outputs.map((output) => (
              <View key={output.name} accessible style={{ flexDirection: 'row', gap: 12, minHeight: 28, alignItems: 'center' }}>
                <Text style={{ ...atStart(), flex: 1, fontSize: 15, color: theme.text }}>{output.name}</Text>
                <Text style={{ fontSize: 14, color: theme.muted }}>{output.type}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {failing}
      </ScrollView>
      {choice ? (
        <Choices
          {...choice}
          onBack={back}
          theme={theme}
          words={words}
          onPick={(value) => {
            choice.onPick(value);
            back();
          }}
        />
      ) : null}
    </View>
  );
});
