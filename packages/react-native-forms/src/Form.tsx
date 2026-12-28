import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Keyboard, ScrollView, Text, useColorScheme, View, type ViewHandle } from 'react-native';
import { format } from './calendar';
import { Context, type FieldRenderProps, type FormContext, type FormLabels, type Typing } from './context';
import { dateOf, parseDay, parseTime, today } from './day';
import { named, type FormDevice, type PickedFile } from './device';
import { createForm, defaultLabels, fetchOptions, type EngineOptions, type FormEngine, type LoadOptions } from './engine';
import { FieldView } from './fields';
import { MOST_FILES } from './files';
import { pointOf, writeNumber } from './numbers';
import { bold, Button, words } from './parts';
import { Summary } from './Summary';
import { createLook, type FormTheme } from './theme';
import type { Answers, CheckLabels, FieldError, FileAnswer, FormDefinition } from './types';

export type SubmitResult = void | { errors?: Record<string, string> };

export interface FormProps {
  form: FormDefinition;
  /** Answers to begin with. Later changes of this are not looked at. */
  answers?: Answers;
  onChange?: (answers: Answers) => void;
  /** Only called when there is no error. Give `errors` back to show them at their fields. */
  onSubmit?: (answers: Answers) => SubmitResult | Promise<SubmitResult>;
  labels?: Partial<FormLabels & CheckLabels>;
  theme?: FormTheme;
  colorScheme?: 'light' | 'dark';
  /** Such as `de-DE`. Decides how numbers, dates and times are read and written, and which texts are taken of a form in several languages. Default: as the phone. */
  locale?: string;
  /** Another calendar for dates, by its name in `Intl`, such as `persian`. Answers stay `YYYY-MM-DD`. */
  calendar?: string;
  /** `pages`: one page after the other, with "Next" and "Back". `scroll`: all on one. Default `pages`. */
  layout?: 'pages' | 'scroll';
  /** Shows all answers before they are sent. */
  summary?: boolean;
  /** The camera, files, signatures and more, for fields that need them. See `expoDevice`. */
  device?: FormDevice;
  /** Gets options for `optionsFrom`, for instance with a token, or from what the app has stored. Default: fetches them. */
  loadOptions?: LoadOptions;
  /** The page to begin with, counted from 0. */
  startPage?: number;
  /** `'summary'` when that is shown. */
  onPage?: (page: number | 'summary') => void;
  /** Draws a field in your own way. Return `undefined` for those that stay as they are. */
  renderField?: (props: FieldRenderProps) => ReactNode | undefined;
  /** Kept free below the form, for instance the safe area. */
  bottomInset?: number;
  testID?: string;
}

export interface FormHandle {
  engine: FormEngine;
  /** `true` when there was no error and the answers were sent. */
  submit(): Promise<boolean>;
  /** Adds photos or files from elsewhere to a field, by its name or a place such as `parts[0].photos`. */
  addFiles(place: string, files: PickedFile[]): Promise<void>;
  focus(id: string): void;
  /** Goes to the page before. `false` on the first one: for the back button of Android. */
  back(): boolean;
}

const LABELS: FormLabels = {
  submit: 'Send', yes: 'Yes', no: 'No', add: 'Add', remove: 'Remove', notSent: 'This could not be sent. Please try again.', mustAnswer: 'required', row: (list, number) => `${list} ${number}`,
  next: 'Next', back: 'Back', review: 'Check answers', summary: 'Your answers', change: 'Change', page: (number, count) => `Page ${number} of ${count}`, unanswered: 'No answer',
  choose: 'Choose', search: 'Search', nothingFound: 'Nothing found', loadingOptions: 'Loading…', optionsFailed: 'The options could not be loaded.', tryAgain: 'Try again', answerFirst: (name) => `Please answer “${name}” first.`, done: 'Done', clear: 'Clear', close: 'Close', rated: (value, highest) => `${value} of ${highest}`,
  previousMonth: 'Previous month', nextMonth: 'Next month', chooseYear: 'Choose a year', hour: 'Hour', minute: 'Minute',
  takePhoto: 'Take a photo', choosePhotos: 'Choose photos', chooseFiles: 'Choose files', photo: (number, count) => `Photo ${number} of ${count}`, noPreview: 'No preview',
  locate: 'Use my location', locating: 'Looking for your location…', locateAgain: 'Locate again', within: (meters) => `± ${meters} m`,
  scan: 'Scan a code', scanHint: 'Point the camera at the code', signed: 'Signed',
  noAccess: 'The app may not use this. You can allow it in the settings.', openSettings: 'Open settings', failed: 'That did not work. Please try again.', notHere: 'This cannot be filled in with this version of the app.',
};

/** What a `DraftForm` adds: it copies files, and remembers where a photo belongs in case Android closes the app meanwhile. */
export interface KeepingDevice extends FormDevice {
  keep?(file: FileAnswer): Promise<FileAnswer>;
  asking?(place: string | undefined): void;
}

/** How many fields are drawn at first, and with each frame after. */
const FIRST = 12;
const MORE = 8;
/** Room between a field and the keyboard. */
const AIR = 16;

/** After a change, before options of a server are asked for. */
const PAUSE = 250;

const phoneLanguage = () => { try { return Intl.DateTimeFormat().resolvedOptions().locale; } catch { return undefined; } };

/** The engine of a form. Stays the same while the form says the same, also if the object is made anew with each drawing. */
export function useFormEngine(form: FormDefinition, { about = '', ...options }: EngineOptions & { /** Another one makes the texts of errors anew. */ about?: string } = {}): FormEngine {
  const kept = useRef<{ form: FormDefinition; key: string; text: string; engine: FormEngine } | null>(null);
  const key = `${options.language} ${about}`;
  if (kept.current?.form !== form || kept.current.key !== key) {
    const text = JSON.stringify(form);
    if (kept.current?.text === text && kept.current.key === key) kept.current.form = form;
    else kept.current = { form, key, text, engine: createForm(form, kept.current ? { ...options, answers: kept.current.engine.draft(), tolerant: true } : options) };
  }
  return kept.current!.engine;
}

export const Form = forwardRef<FormHandle, FormProps>(function Form({ form, answers, onChange, onSubmit, labels: given, theme, colorScheme, locale, calendar, layout = 'pages', summary = false, device, loadOptions, startPage = 0, onPage, renderField, bottomInset = 0, testID = 'form' }, ref) {
  const write = useMemo(() => {
    const point = pointOf(locale);
    const day = (value: string) => { const read = parseDay(value); return read ? format(dateOf(read), locale, { calendar, day: 'numeric', month: 'long', year: 'numeric' }) : value; };
    const time = (value: string) => { const read = parseTime(value); return read ? format(dateOf({ year: 2023, month: 1, day: 1 }, ...read), locale, { hour: 'numeric', minute: '2-digit' }) : value; };
    return { point, write: (value: unknown) => writeNumber(value, point), writeDay: day, writeTime: time };
  }, [locale, calendar]);
  const when = (label: 'earliest' | 'latest') => (value: string) => (given?.[label] ?? defaultLabels[label])(value.includes(':') ? write.writeTime(value) : write.writeDay(value));
  const engine = useFormEngine(form, { answers, tolerant: true, language: locale ?? phoneLanguage(), about: `${calendar} ${JSON.stringify(given)}`, labels: { ...given, earliest: when('earliest'), latest: when('latest') } });
  const system = useColorScheme();
  const dark = (colorScheme ?? system) === 'dark';
  const look = useMemo(() => createLook(dark, theme), [dark, JSON.stringify(theme)]);
  const now = useRef({ onChange, onSubmit, renderField, onPage, device, loadOptions });
  now.current = { onChange, onSubmit, renderField, onPage, device, loadOptions };
  const [, draw] = useReducer((count: number) => count + 1, 0);
  const [drawn, setDrawn] = useState(FIRST);
  const [sending, setSending] = useState(false);
  const [wanted, setPage] = useState<number | 'summary'>(startPage);
  /** Someone came from the summary to change something, and goes back there. */
  const [changing, setChanging] = useState(false);
  /** The field with the first error, until it is on the screen. */
  const [first, setFirst] = useState<{ id: string; message: string } | null>(null);
  const [covered, setCovered] = useState(0);
  const [held, setHeld] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Photos that are being copied. Until then the form cannot be sent, as they would be missing. */
  const [copying, setCopying] = useState(0);
  const copies = useRef(new Set<Promise<void>>()).current;

  const scroller = useRef<ScrollView | null>(null);
  const offset = useRef(0);
  const keyboardTop = useRef(Infinity);
  const inputs = useRef(new Map<string, Typing>()).current;
  const views = useRef(new Map<string, ViewHandle>()).current;
  const current = useRef<string | null>(null);
  /** Where the field with the keyboard was in the form, to keep it in its place when others come and go. */
  const anchor = useRef<{ id: string; y: number } | null>(null);
  const [typing, setTyping] = useState(false);

  useEffect(() => engine.watchPages(draw), [engine]);
  useEffect(() => engine.watchAnswers(() => now.current.onChange?.(engine.answers())), [engine]);

  /** Gets what is needed of the options of servers. Each address is asked once, also when several fields need it. */
  const load = useMemo(() => {
    const lists = new Map<string, Promise<unknown>>();
    const waiting = new Set<string>();
    return () => engine.missingOptions().forEach(({ id, at: _, ...request }) => {
      const key = `${request.name} ${request.url}`;
      const mine = `${id} ${request.url}`;
      if (waiting.has(mine)) return;
      waiting.add(mine);
      if (!lists.has(key)) lists.set(key, Promise.resolve().then(() => (now.current.loadOptions ?? fetchOptions)(request)));
      lists.get(key)!.then((data) => engine.setOptions(id, request.url, data ?? undefined)).catch((error) => {
        console.warn(`The options of "${request.name}" could not be loaded.`, error);
        lists.delete(key);
        engine.setOptions(id, request.url, 'failed');
      }).then(() => { waiting.delete(mine); });
    });
  }, [engine]);
  useEffect(() => {
    load();
    let timer: number | undefined;
    // Not for each letter that is typed.
    const stop = engine.watchAnswers(() => { clearTimeout(timer); timer = setTimeout(load, PAUSE); });
    return () => { stop(); clearTimeout(timer); };
  }, [engine, load]);

  /** Brings a field between the top and the keyboard. */
  const reveal = useCallback((id: string | null, animated = true) => {
    const view = id === null ? undefined : views.get(id);
    const list = scroller.current as unknown as ViewHandle & { scrollTo(to: object): void } | null;
    if (!view || !list) return;
    list.measureInWindow((_x, top, _w, height) => view.measureInWindow((_a, y, _b, tall) => {
      const end = Math.min(top + height, keyboardTop.current) - AIR;
      const place = y + offset.current;
      const moved = anchor.current?.id === id ? place - anchor.current.y : 0;
      anchor.current = id === current.current ? { id: id!, y: place } : null;
      const at = y - moved;
      // The top of a field that is taller than the room there is, as its label is there.
      const by = moved + (at < top + AIR ? at - top - AIR : at + tall > end ? Math.min(at + tall - end, at - top - AIR) : 0);
      if (Math.abs(by) > 1) list.scrollTo({ y: Math.max(0, offset.current + by), animated });
    }));
  }, [views]);

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', ({ endCoordinates }) => {
      keyboardTop.current = endCoordinates.screenY;
      const list = scroller.current as unknown as ViewHandle | null;
      list?.measureInWindow((_x, top, _w, height) => {
        setCovered(Math.max(0, top + height - endCoordinates.screenY));
        requestAnimationFrame(() => reveal(current.current));
      });
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      keyboardTop.current = Infinity;
      setCovered(0);
    });
    return () => { shown.remove(); hidden.remove(); };
  }, [reveal]);

  const pages = engine.pages();
  const steps = pages.flatMap(({ visible }, index) => (visible ? [index] : []));
  // A page can disappear while it is shown. Then it is the one before.
  const page = wanted === 'summary' ? wanted : steps.filter((index) => index <= wanted).pop() ?? steps[0] ?? 0;
  const together = layout === 'scroll';
  const shown = page === 'summary' ? [] : together ? steps : [page];
  const place = page === 'summary' ? steps.length : together ? steps.length - 1 : steps.indexOf(page);
  const count = shown.reduce((sum, index) => sum + pages[index].ids.length, 0);
  useEffect(() => {
    if (drawn >= count) return;
    const frame = requestAnimationFrame(() => setDrawn((before) => before + MORE));
    return () => cancelAnimationFrame(frame);
  }, [drawn, count]);

  /** All fields that take the keyboard, as they stand on the screen. */
  const typed = useCallback(() => {
    const found: string[] = [];
    const walk = (ids: string[]) => ids.forEach((id) => {
      const { visible, field, rows, readOnly } = engine.state(id);
      if (!visible) return;
      if ((field.type === 'text' || field.type === 'number') && !readOnly) found.push(id);
      rows?.forEach((key) => walk(engine.fieldsOf(id, key)));
    });
    engine.pages().forEach((page) => page.visible && walk(page.ids));
    return found.filter((id) => inputs.has(id));
  }, [engine, inputs]);

  const addFiles = useCallback((id: string, files: PickedFile[]) => {
    const work = (async () => {
      for (const file of files) {
        const kept = await (now.current.device as KeepingDevice | undefined)?.keep?.(named(file)) ?? named(file);
        // The row of a list can be gone by now.
        if (!engine.has(id)) return;
        const { field, value } = engine.state(id);
        if (field.type !== 'photo' && field.type !== 'file') return;
        const before = (value as FileAnswer[] | undefined) ?? [];
        if (before.length < (field.max ?? MOST_FILES)) engine.set(id, [...before, kept]);
      }
      if (engine.has(id)) engine.leave(id);
    })();
    copies.add(work);
    setCopying((count) => count + 1);
    return work.finally(() => { copies.delete(work); setCopying((count) => count - 1); });
  }, [engine, copies]);

  const context = useMemo<FormContext>(() => ({
    engine, look, ...write, locale, calendar, bottomInset, today,
    labels: { ...LABELS, ...given },
    notNumber: given?.number ?? defaultLabels.number,
    join: (id, typing) => { inputs.set(id, typing); return () => { if (inputs.get(id) === typing) inputs.delete(id); }; },
    focused: (id) => { current.current = id; anchor.current = null; setTyping(true); reveal(id); },
    left: (id) => { if (current.current === id) { current.current = null; setTyping(false); } },
    next: (id) => {
      const order = typed();
      const after = order[order.indexOf(id) + 1];
      if (after) inputs.get(after)!.focus();
      else Keyboard.dismiss();
    },
    hold: setHeld,
    device: () => now.current.device ?? {},
    reload: (id) => {
      const url = engine.optionsUrl(id);
      if (url === undefined) return;
      engine.setOptions(id, url, null);
      load();
    },
    fetchFiles: async (id, get) => {
      const device = now.current.device as KeepingDevice | undefined;
      device?.asking?.(engine.placeOf(id));
      try {
        const found = await get();
        if (found?.length) await addFiles(id, found);
      } finally {
        device?.asking?.(undefined);
      }
    },
    place: (id, view) => { if (view) views.set(id, view as ViewHandle); else views.delete(id); },
    renderField: renderField && ((props) => now.current.renderField?.(props)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [engine, look, write, locale, calendar, bottomInset, inputs, views, reveal, typed, addFiles, load, !!renderField, JSON.stringify(given)]);

  const showFirst = (id: string, message: string) => {
    const typing = inputs.get(id);
    if (typing) typing.focus();
    else Keyboard.dismiss();
    requestAnimationFrame(() => reveal(id));
    AccessibilityInfo.announceForAccessibility?.(message);
  };

  const go = (to: number | 'summary', error?: { id: string; message: string }) => {
    setFailed(false);
    const same = to === page || (together && to !== 'summary' && page !== 'summary');
    if (error) setFirst({ id: error.id, message: error.message });
    // The first error can be far down.
    if (same) return setDrawn((before) => (error ? Math.max(before, count) : before));
    Keyboard.dismiss();
    current.current = null;
    anchor.current = null;
    offset.current = 0;
    setTyping(false);
    setDrawn(FIRST);
    setPage(to);
    now.current.onPage?.(to);
    if (error) return;
    const number = to === 'summary' ? 0 : steps.indexOf(to) + 1;
    AccessibilityInfo.announceForAccessibility?.(to === 'summary' ? context.labels.summary : [context.labels.page(number, steps.length), pages[to].title].filter(Boolean).join(', '));
  };
  /** `true` when there is none. */
  const goToError = ([error]: FieldError[]) => {
    if (!error) return true;
    if (page === 'summary') setChanging(true);
    go(engine.pageOf(error.id), error);
    return false;
  };
  useEffect(() => {
    if (!first || drawn < count) return;
    const frame = requestAnimationFrame(() => { setFirst(null); showFirst(first.id, first.message); });
    return () => cancelAnimationFrame(frame);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, drawn, count, page]);

  const forth = () => {
    if (page === 'summary') return void submit();
    if (together || place === steps.length - 1 || changing) {
      if (!goToError(engine.check(changing && !together ? page : undefined))) return;
      // What was changed can bring new questions on other pages.
      if (!goToError(engine.check())) return;
      if (!summary) return void submit();
      setChanging(false);
      return go('summary');
    }
    if (goToError(engine.check(page))) go(steps[place + 1]);
  };
  const back = () => {
    if (place <= 0 || (together && page !== 'summary')) return false;
    setChanging(false);
    go(page === 'summary' ? steps[steps.length - 1] : steps[place - 1]);
    return true;
  };

  const submit = async (): Promise<boolean> => {
    if (sending || !goToError(engine.check())) return false;
    setSending(true);
    setFailed(false);
    try {
      const result = await now.current.onSubmit?.(engine.answers());
      if (!result?.errors) return true;
      const lost = engine.tell(result.errors);
      if (lost.length) console.warn(`These errors belong to no field of the form: ${lost.join(', ')}`);
      goToError(engine.errors());
      return !Object.keys(result.errors).length;
    } catch (error) {
      // Mostly no connection. The answers stay, so that it can be tried again.
      console.warn('The answers of the form were not sent.', error);
      setFailed(true);
      AccessibilityInfo.announceForAccessibility?.(context.labels.notSent);
      return false;
    } finally {
      setSending(false);
    }
  };
  const latest = useRef(submit);
  latest.current = submit;
  useImperativeHandle(ref, () => ({
    engine, back,
    submit: async () => {
      if (copies.size) await Promise.all([...copies].map((work) => work.catch(() => {})));
      return latest.current();
    },
    focus: (id) => inputs.get(id)?.focus(),
    addFiles: async (place, files) => {
      const id = engine.idAt(place);
      if (id === undefined) throw new Error(`There is no field "${place}" in this form.`);
      await addFiles(id, files);
    },
  }));

  let left = drawn;
  return (
    <Context.Provider value={context}>
      {!together && steps.length > 1 && page !== 'summary' ? (
        <View testID={`${testID}-progress`} accessible accessibilityRole="progressbar" accessibilityLabel={context.labels.page(place + 1, steps.length)} accessibilityValue={{ min: 0, max: steps.length, now: place + 1 }} style={{ backgroundColor: look.colors.background, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4, gap: 6 }}>
          <Text style={words(look, { color: look.colors.mutedText, fontSize: look.fontSize - 2 })}>{context.labels.page(place + 1, steps.length)}</Text>
          <View style={{ height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: look.colors.pressed }}><View style={{ height: 6, borderRadius: 3, width: `${((place + 1) / steps.length) * 100}%`, backgroundColor: look.colors.primaryText }} /></View>
        </View>
      ) : null}
      <ScrollView
        // A new one for each page: it begins at its top, and nothing is left of the page before.
        key={together && page !== 'summary' ? 'form' : page}
        ref={scroller}
        testID={testID}
        style={{ flex: 1, backgroundColor: look.colors.background }}
        contentContainerStyle={{ padding: 16, paddingBottom: 16 + Math.max(bottomInset, covered) }}
        keyboardShouldPersistTaps="handled"
        // What is on the screen stays when fields further up come and go. While someone types, `reveal` sees to it.
        maintainVisibleContentPosition={typing ? undefined : { minIndexForVisible: 0 }}
        scrollEnabled={!held}
        scrollEventThrottle={16}
        onScroll={({ nativeEvent }) => { offset.current = nativeEvent.contentOffset.y; }}
        onContentSizeChange={() => reveal(current.current, false)}
      >
        {engine.form.title && (page === steps[0]) ? <Text key="title" accessibilityRole="header" style={bold(look, { color: look.colors.text, fontSize: look.fontSize + 10, paddingBottom: 14 })}>{engine.form.title}</Text> : null}
        {page === 'summary' ? <Text key="summary" accessibilityRole="header" style={bold(look, { color: look.colors.text, fontSize: look.fontSize + 6, paddingBottom: 14 })}>{context.labels.summary}</Text> : null}
        {page === 'summary' ? <Summary key="answers" onChange={(index) => { setChanging(true); go(index); }} /> : null}
        {shown.flatMap((index) => {
          const page = pages[index];
          const ids = page.ids.slice(0, Math.max(0, left));
          left -= page.ids.length;
          return [
            page.title && ids.length ? <Text key={`page-${index}`} accessibilityRole="header" style={bold(look, { color: look.colors.text, fontSize: look.fontSize + 6, paddingBottom: 14 })}>{page.title}</Text> : null,
            ...ids.map((id) => <FieldView key={id} id={id} />),
          ];
        })}
        {drawn < count ? null : (
          <View key="buttons" style={{ gap: 8, paddingTop: 4 }}>
            {failed ? <Text testID={`${testID}-failed`} accessibilityLiveRegion="polite" style={words(look, { color: look.colors.dangerText })}>{context.labels.notSent}</Text> : null}
            {page !== 'summary' && !together && (changing || place < steps.length - 1)
              ? <Button look={look} main busy={copying > 0} testID={`${testID}-next`} label={changing ? context.labels.review : context.labels.next} onPress={forth} />
              : page !== 'summary' && summary ? <Button look={look} main busy={copying > 0} testID={`${testID}-review`} label={context.labels.review} onPress={forth} />
              : onSubmit ? <Button look={look} main busy={sending || copying > 0} testID={`${testID}-submit`} label={context.labels.submit} onPress={forth} /> : null}
            {page === 'summary' || (!together && place > 0) ? <Button look={look} disabled={sending} testID={`${testID}-back`} label={context.labels.back} onPress={() => void back()} /> : null}
          </View>
        )}
        <View key="end" />
      </ScrollView>
    </Context.Provider>
  );
});
