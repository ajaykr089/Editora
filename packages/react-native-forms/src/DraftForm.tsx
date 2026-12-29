import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, ActivityIndicator, Text, useColorScheme, View } from 'react-native';
import type { FileAnswer } from './types';
import { mapFiles } from './files';
import type { FormFiles } from './device';
import { Form, type KeepingDevice, type FormHandle, type FormProps, type SubmitResult } from './Form';
import { Button, words } from './parts';
import { createLook } from './theme';
import { isObject } from './rules';
import type { Answers, FormDefinition } from './types';

/** What is kept of a form that is being filled in. */
export interface FormDraft {
  answers: Answers;
  page: number;
  /** The `version` of the form the answers were given to. */
  version?: FormDefinition['version'];
  /** Names of the photos and files that were copied for it. They are removed with the draft. */
  files?: string[];
  /** Where a photo belongs that is being taken, and since when. Android may close the app meanwhile. */
  waiting?: { at: string; since: number };
}

export type DraftStatus = 'loading' | 'clean' | 'unsaved' | 'saving' | 'saved' | 'failed';

/** One draft, as `@editora/react-native-drafts` has it. Your own storage can offer the same. */
export interface OpenFormDraft {
  /** Must give the same object until something has changed. */
  getState(): { status: DraftStatus; found: { value: FormDraft } | null };
  subscribe(run: () => void): () => void;
  save(value: FormDraft): void;
  restore(): FormDraft | undefined;
  discard(): Promise<void>;
  /** Sends, and removes the draft once that has worked. */
  submit<R>(value: FormDraft, send: (value: FormDraft) => Promise<R> | R): Promise<R>;
  close(): Promise<void>;
}

export interface FormDrafts { open(key: string): OpenFormDraft }

const LOADING = { status: 'loading' as const, found: null };

export interface DraftLabels {
  found: string;
  /** When the form has another `version` than the draft. */
  changed: string;
  resume: string;
  startAgain: string;
}
const LABELS: DraftLabels = {
  found: 'You have already begun this form.',
  changed: 'The form has changed since. Please check your answers.',
  resume: 'Continue',
  startAgain: 'Start again',
};

export interface DraftFormProps extends FormProps {
  /** `createDrafts<FormDraft>({ storage })` of `@editora/react-native-drafts`. */
  drafts: FormDrafts;
  /** Which form this is, for instance `inspection-${carId}`. */
  draftKey: string;
  /** `ask` (default) or go on without asking. */
  resume?: 'ask' | 'always';
  draftLabels?: Partial<DraftLabels>;
  /** For a small "Saved" in your header. */
  onDraftStatus?: (status: DraftStatus) => void;
}

const REFUSED = {};

/** A photo in a draft has the name of its copy, as the address of it can be another one after an update of the app. */
type Copied = FileAnswer & { copy?: string };

/** The copies of one draft. */
function createCopies(files: FormFiles | undefined) {
  const names = new Map<string, string>();
  const all = new Set<string>();
  return {
    names: all,
    keep: files && (async (file: FileAnswer) => {
      const name = await files.keep(file.uri);
      const uri = files.uri(name);
      names.set(uri, name);
      all.add(name);
      return { ...file, uri };
    }),
    pack: (form: FormDefinition, answers: Answers) => mapFiles(form, answers, (file) => (names.has(file.uri) ? { ...file, uri: '', copy: names.get(file.uri) } as Copied : file)),
    unpack: (form: FormDefinition, draft: FormDraft) => {
      draft.files?.forEach((name) => all.add(name));
      return mapFiles(form, draft.answers, (file: Copied) => {
        if (!files || typeof file.copy !== 'string') return file;
        const uri = files.uri(file.copy);
        names.set(uri, file.copy);
        return { ...file, uri };
      });
    },
    clear: async (more: string[] = []) => {
      const gone = new Set([...all, ...more]);
      all.clear();
      // What cannot be removed only takes room. The answers were sent.
      for (const name of gone) await Promise.resolve().then(() => files?.remove(name)).catch(() => {});
    },
  };
}

/** A form that keeps what was entered, also when the app is closed or crashes. The draft goes once the answers were sent. */
export const DraftForm = forwardRef<FormHandle, DraftFormProps>(function DraftForm({ draftKey, ...props }, ref) {
  // Another key is another form, with nothing left of the one before.
  return <Kept key={draftKey} draftKey={draftKey} {...props} handle={ref} />;
});

function Kept({ drafts, draftKey, resume = 'ask', draftLabels, onDraftStatus, handle, ...props }: DraftFormProps & { handle: React.ForwardedRef<FormHandle> }) {
  const [draft, setDraft] = useState<OpenFormDraft | null>(null);
  useEffect(() => {
    const own = drafts.open(draftKey);
    setDraft(own);
    return () => void own.close();
  }, [drafts, draftKey]);
  const { found, status } = useSyncExternalStore(useCallback((run: () => void) => draft?.subscribe(run) ?? (() => {}), [draft]), () => draft?.getState() ?? LOADING, () => LOADING);
  const form = useRef<FormHandle | null>(null);
  const page = useRef(0);
  /** Nothing is kept of a form that was only looked at. */
  const entered = useRef(false);
  const [start, setStart] = useState<FormDraft | 'new' | null>(null);
  const labels = { ...LABELS, ...draftLabels };
  const system = useColorScheme();
  const look = createLook((props.colorScheme ?? system) === 'dark', props.theme);

  const { files } = props.device ?? {};
  const [copies] = useState(() => createCopies(files));
  const waiting = useRef<FormDraft['waiting']>(undefined);
  const device: KeepingDevice | undefined = props.device && {
    ...props.device,
    keep: copies.keep,
    asking: (place) => {
      waiting.current = place === undefined ? undefined : { at: place, since: Date.now() };
      // Written before the camera opens, also when it is the first thing someone does.
      if (place !== undefined) draft?.save(now());
      else if (entered.current) save();
      else draft?.discard().catch(() => {});
    },
  };

  const begun = useRef(false);
  const begin = (go: () => FormDraft | undefined | void) => {
    // Taking the draft over is already a change of it, and must not begin a second time.
    if (begun.current) return;
    begun.current = true;
    const read = go();
    // Storage is outside of our hands: what is no draft of a form is left alone.
    const kept = isObject(read?.answers) ? { ...read! } : undefined;
    entered.current = !!kept;
    if (kept) kept.answers = copies.unpack(props.form, kept);
    page.current = kept?.page ?? props.startPage ?? 0;
    setStart(kept ?? 'new');
  };
  useEffect(() => {
    if (status === 'loading' || start) return;
    if (!found) begin(() => {});
    else if (resume === 'always') begin(() => draft!.restore());
    else AccessibilityInfo.announceForAccessibility?.(labels.found);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, found, start, resume]);
  useEffect(() => { onDraftStatus?.(status); }, [status, onDraftStatus]);
  // Android can close the app while its camera is open. The photo is not lost then.
  useEffect(() => {
    if (!start || start === 'new' || !isObject(start.waiting)) return;
    const { at, since } = start.waiting;
    // Kept without `waiting` afterwards: whoever comes back once more must not get a later photo here.
    props.device?.pending?.(since).then(async (found) => { if (found?.length) await form.current?.addFiles(at, found); }).catch((error) => console.warn('A photo that was taken before could not be added.', error)).then(() => { if (!waiting.current) save(); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start]);
  // The form makes a new handle with each drawing, so these ask for the one of now.
  useImperativeHandle(handle, () => (start ? {
    get engine() { return form.current!.engine; },
    submit: () => form.current!.submit(),
    focus: (id) => form.current!.focus(id),
    back: () => form.current?.back() ?? false,
    addFiles: (place, files) => form.current!.addFiles(place, files),
  } : null!), [start]);

  const now = (): FormDraft => ({
    answers: copies.pack(props.form, form.current!.engine.draft()),
    page: page.current,
    ...(props.form.version !== undefined && { version: props.form.version }),
    ...(copies.names.size && { files: [...copies.names] }),
    ...(waiting.current !== undefined && { waiting: waiting.current }),
  });
  const save = () => { if (entered.current && form.current) draft?.save(now()); };

  if (!start) {
    return (
      <View style={{ flex: 1, padding: 16, gap: 16, justifyContent: 'center', backgroundColor: look.colors.background }}>
        {status === 'loading' || !found || resume === 'always' ? <ActivityIndicator color={look.colors.primaryText} /> : (
          <>
            <Text style={words(look, { textAlign: 'center' })}>{labels.found}</Text>
            {found.value.version !== props.form.version ? <Text style={words(look, { textAlign: 'center' })}>{labels.changed}</Text> : null}
            <Button look={look} main testID="draft-resume" label={labels.resume} onPress={() => begin(() => draft!.restore())} />
            <Button look={look} testID="draft-again" label={labels.startAgain} onPress={() => begin(() => { const old = found.value.files; draft!.discard().then(() => copies.clear(Array.isArray(old) ? old : []), () => {}); })} />
          </>
        )}
      </View>
    );
  }
  const { onSubmit, onChange, onPage } = props;
  return (
    <Form
      {...props}
      device={device}
      ref={form}
      answers={start === 'new' ? props.answers : start.answers}
      startPage={start === 'new' ? props.startPage : start.page}
      onChange={(answers) => { entered.current = true; save(); onChange?.(answers); }}
      onPage={(to) => { if (to !== 'summary') page.current = to; save(); onPage?.(to); }}
      onSubmit={onSubmit && (async (answers) => {
        let result: SubmitResult = undefined;
        try {
          await draft!.submit(now(), async () => {
            result = await onSubmit(answers);
            // The server has not taken them, so the draft has to stay.
            if (result?.errors && Object.keys(result.errors).length) throw REFUSED;
          });
          await copies.clear();
        } catch (error) {
          if (error !== REFUSED) throw error;
        }
        return result;
      })}
    />
  );
}
