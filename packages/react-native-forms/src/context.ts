import { createContext, useContext, useSyncExternalStore } from 'react';
import type { Day } from './day';
import type { FormEngine } from './engine';
import type { Look } from './theme';
import type { FieldState } from './types';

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
  renderField?: (props: FieldRenderProps) => React.ReactNode | undefined;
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
