import { filesIn, mapFiles, tidyFile } from './files';
import { textIn } from './language';
import type { Answers, FileAnswer, FormDefinition } from './types';

/** What is kept of a form until it is sent. */
export interface SendingForm {
  /** Without the addresses of photos and files: those are in the job. */
  answers: Answers;
  /** Where each file belongs, such as `parts[0].photos[1]`. */
  places: string[];
  title?: string;
  version?: FormDefinition['version'];
}

/** A job as `createOutbox` of `@editora/react-native-drafts` has it. */
export interface FormJob {
  id: string;
  type: string;
  payload: any;
  state: 'waiting' | 'running' | 'failed';
  progress?: number;
  error?: string;
  createdAt: number;
  files?: string[];
}

export interface FormOutbox {
  add(type: any, payload: SendingForm, options?: { files?: string[]; replace?: string; group?: string }): Promise<string>;
  retry(id?: string): Promise<void>;
  remove(id: string): Promise<void>;
  getState(): { jobs: readonly FormJob[]; online: boolean; loading: boolean };
  subscribe(run: () => void): () => void;
}

interface SendingContext {
  id: string;
  files: string[];
  signal: AbortSignal;
  onProgress(part: number): void;
  step<R>(name: string, work: () => Promise<R> | R): Promise<R>;
}

/** Puts something else at a place such as `parts[0].photos[1]`. */
function put(answers: Answers, place: string, change: (file: FileAnswer) => FileAnswer) {
  const parts = place.split(/[.[\]]+/).filter(Boolean);
  const last = parts.pop()!;
  const inside = parts.reduce<any>((at, part) => at[part], answers);
  inside[last] = change(inside[last]);
}

/**
 * Hands a form that was filled in to an outbox, which sends it when it can. Resolves once it is kept on the phone, with its
 * photos: from then on nothing is lost. With `replace`, it takes the place of one by that name that was not sent yet.
 */
export function sendLater(outbox: FormOutbox, type: string, form: FormDefinition, answers: Answers, { title = form.title === undefined ? undefined : textIn(form.title, form.language), ...options }: { title?: string; replace?: string; group?: string } = {}): Promise<string> {
  const files = filesIn(form, answers);
  const payload: SendingForm = {
    answers: mapFiles(form, answers, (file) => ({ ...file, uri: '' })),
    places: files.map(({ at }) => at),
    ...(title !== undefined && { title }),
    ...(form.version !== undefined && { version: form.version }),
  };
  return outbox.add(type, payload, { ...options, files: files.map(({ file }) => file.uri) });
}

export interface SendFormOptions<R> {
  /** Sends one photo or file. Gives its address on your server, which takes the place of `uri` in the answers. Not needed without files. */
  upload?(file: FileAnswer, context: { /** The same at every attempt. */ id: string; signal: AbortSignal; onProgress(part: number): void }): Promise<string>;
  /** Sends the answers, after all files. Send `id` along: when it comes twice, your server has already got them. */
  send(answers: Answers, context: { id: string; signal: AbortSignal; title?: string; version?: FormDefinition['version'] }): Promise<R> | R;
}

/** A handler for `createOutbox`: first each file, then the answers. What was uploaded is not uploaded again, also after the app was closed. */
export function formSender<R>({ upload, send }: SendFormOptions<R>) {
  return async ({ answers, places, title, version }: SendingForm, { id, files, signal, onProgress, step }: SendingContext): Promise<R> => {
    const whole = JSON.parse(JSON.stringify(answers)) as Answers;
    if (places.length && !upload) throw Object.assign(new Error('There are files to send, and formSender has no "upload".'), { permanent: true });
    // The answers themselves are the last of the parts.
    const parts = places.length + 1;
    for (const [index, place] of places.entries()) {
      let local!: FileAnswer;
      put(whole, place, (file) => (local = { ...file, uri: files[index] }));
      const name = `file ${index}`;
      const uri = await step(name, () => upload!(local, { id: `${id}-${index}`, signal, onProgress: (part) => onProgress((index + Math.min(1, Math.max(0, part))) / parts) }));
      put(whole, place, (file) => ({ ...file, uri }));
      onProgress((index + 1) / parts);
    }
    return send(whole, { id, signal, title, version });
  };
}

/** The answers of a job that was not sent, with its photos, to open the form again. `remove` the job once the new one is kept. */
export function answersOf(job: FormJob): Answers {
  const { answers, places } = job.payload as SendingForm;
  const whole = JSON.parse(JSON.stringify(answers)) as Answers;
  places.forEach((place, index) => put(whole, place, (file) => tidyFile({ ...file, uri: job.files?.[index] ?? '' }) ?? file));
  return whole;
}
