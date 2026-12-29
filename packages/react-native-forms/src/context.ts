import { createContext, useContext, useSyncExternalStore } from 'react';
import type { Day } from './day';
import type { FormDevice, PickedFile } from './device';
import type { FormEngine } from './engine';
import type { Look } from './theme';
import type { Field, FieldState, Option } from './types';

export interface FormLabels {
  submit: string;
  yes: string;
  no: string;
  add: string;
  remove: string;
  /** When `onSubmit` throws, for instance without a connection. */
  notSent: string;
  /** Read aloud after the name of a field that must be filled in. */
  mustAnswer: string;
  /** Read aloud for a row of a list, for instance "Parts 2". */
  row(list: string, number: number): string;
  next: string;
  back: string;
  /** Goes on to the summary. */
  review: string;
  summary: string;
  /** Goes from the summary back to a page. */
  change: string;
  page(number: number, count: number): string;
  /** In the summary and for screen readers, for a field without an answer. */
  unanswered: string;
  choose: string;
  search: string;
  nothingFound: string;
  /** While options come from a server. */
  loadingOptions: string;
  optionsFailed: string;
  tryAgain: string;
  /** For options that hang on another answer, such as the cities of a country. */
  answerFirst(name: string): string;
  done: string;
  clear: string;
  close: string;
  /** Read aloud for one step of a rating. */
  rated(value: string, highest: string): string;
  previousMonth: string;
  nextMonth: string;
  chooseYear: string;
  hour: string;
  minute: string;
  takePhoto: string;
  choosePhotos: string;
  chooseFiles: string;
  photo(number: number, count: number): string;
  /** For a photo the phone cannot show. */
  noPreview: string;
  locate: string;
  locating: string;
  locateAgain: string;
  /** After a location, for instance "± 12 m". */
  within(meters: string): string;
  scan: string;
  /** Below the picture of the camera. */
  scanHint: string;
  signed: string;
  /** Texts for the pad, see `labels` of `@editora/react-native-signature`. */
  signature?: Record<string, string>;
  /** When the person does not allow the camera or the location. */
  noAccess: string;
  openSettings: string;
  /** When the camera, the location or a file does not work. */
  failed: string;
  /** For a field that needs something the app does not offer. */
  notHere: string;
}

export interface FieldRenderProps {
  state: FieldState;
  /** With `unreadable`, this is the error for something that is no answer. */
  set(value: unknown, unreadable?: string): void;
  /** Call it when the field is left, so that its error is shown. */
  leave(): void;
}

/** What a field that takes the keyboard offers to the form. */
export interface Typing { focus(): void }

export interface FormContext {
  engine: FormEngine;
  look: Look;
  labels: FormLabels;
  notNumber: string;
  point: string;
  locale?: string;
  calendar?: string;
  bottomInset: number;
  today(): Day;
  /** Values as people read them. */
  write(value: unknown): string;
  writeDay(value: string): string;
  writeTime(value: string): string;
  /** A field can take the keyboard. Returns how to take it back. */
  join(id: string, typing: Typing): () => void;
  focused(id: string): void;
  left(id: string): void;
  next(id: string): void;
  /** The page stays still while something is dragged. */
  hold(still: boolean): void;
  /** Where a field sits, to bring it into view. */
  place(id: string, view: unknown): void;
  device(): FormDevice;
  /** Asks again for options that could not be loaded. */
  reload(id: string): void;
  /** Gets files from a picker, keeps them and adds them to a field. */
  fetchFiles(id: string, get: () => Promise<PickedFile[] | null>): Promise<void>;
  renderField?: (props: FieldRenderProps) => React.ReactNode | undefined;
  /** Of answers that are only read: options the app has at hand, and whether fields without an answer are left out. */
  known?(field: Field): readonly Option[] | undefined;
  onlyAnswered?: boolean;
}

export const Context = createContext<FormContext | null>(null);

export function useFormContext(): FormContext {
  const context = useContext(Context);
  if (!context) throw new Error('This belongs inside a <Form />.');
  return context;
}

/** The state of one field. Draws again only when this field is another one. */
export function useField(id: string): FieldState {
  const { engine } = useFormContext();
  const state = () => engine.state(id);
  return useSyncExternalStore((run) => engine.watch(id, run), state, state);
}
