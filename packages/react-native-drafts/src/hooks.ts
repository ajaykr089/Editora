import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import type { DraftInfo, Drafts, DraftState, DraftVersion, OpenDraft, OpenOptions } from './drafts';
import type { Handlers, Outbox, OutboxState } from './outbox';

export interface UseDraftOptions<T> extends OpenOptions<T> {
  /** Asks for the latest text when the app goes to the background, for editors that report changes after a pause. */
  read?: () => Promise<T> | T;
}

export interface UseDraft<T> extends DraftState<T> {
  save(value: T): void;
  flush(): Promise<boolean>;
  restore(): T | undefined;
  dismiss(): Promise<void>;
  discard(): Promise<void>;
  submit<R>(value: T, send: (value: T) => Promise<R> | R): Promise<R>;
  versions(): Promise<DraftVersion<T>[]>;
}

const LOADING: DraftState<never> = { status: 'loading', found: null, conflict: false };

/** The draft of one document, for as long as the component is on the screen. */
export function useDraft<T>(drafts: Drafts<T>, key: string, options: UseDraftOptions<T> = {}): UseDraft<T> {
  const { saved, revision } = options;
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });
  const [draft, setDraft] = useState<OpenDraft<T> | null>(null);
  const now = useRef<OpenDraft<T> | null>(null);
  useLayoutEffect(() => {
    const own = drafts.open(key, { saved: latest.current.saved, revision: latest.current.revision });
    now.current = own;
    setDraft(own);
    const app = AppState.addEventListener('change', (state) => {
      const { read } = latest.current;
      if (state === 'active' || !read || own.getState().status === 'loading') return;
      // What is known already is being written meanwhile, in case this one does not answer.
      void Promise.resolve()
        .then(read)
        .then(
          (value) => {
            if (now.current !== own) return;
            own.save(value);
            void own.flush();
          },
          () => undefined
        );
    });
    return () => {
      app.remove();
      now.current = null;
      void own.close();
    };
  }, [drafts, key]);

  const base = saved === undefined ? undefined : JSON.stringify(saved);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else now.current?.rebase({ saved: latest.current.saved, revision });
  }, [base, revision]);

  // While the key changes, the state of the one before is not shown.
  const own = draft?.key === key ? draft : null;
  const state = useSyncExternalStore(
    useCallback((listener: () => void) => own?.subscribe(listener) ?? (() => undefined), [own]),
    () => own?.getState() ?? (LOADING as DraftState<T>),
    () => LOADING as DraftState<T>
  );
  const actions = useMemo(() => {
    const get = (): OpenDraft<T> => {
      if (!now.current) throw new Error('The draft is not open: its component is not on the screen.');
      return now.current;
    };
    return {
      // An editor may report a last change while it is taken away.
      save: (value: T) => now.current?.save(value),
      flush: async () => (now.current ? now.current.flush() : true),
      restore: () => get().restore(),
      dismiss: async () => get().dismiss(),
      discard: async () => get().discard(),
      submit: async <R,>(value: T, send: (value: T) => Promise<R> | R) => get().submit(value, send),
      versions: async () => get().versions(),
    };
  }, []);
  return useMemo(() => ({ ...state, ...actions }), [state, actions]);
}

/** Every draft that is kept, the newest first. `null` until they were read. */
export function useDrafts(drafts: Drafts<any>): DraftInfo[] | null {
  const [all, setAll] = useState<DraftInfo[] | null>(null);
  useEffect(() => {
    let turn = 0;
    const read = () => {
      const own = (turn += 1);
      void drafts.list().then(
        (list) => own === turn && setAll(list),
        () => own === turn && setAll((before) => before ?? [])
      );
    };
    read();
    const off = drafts.subscribe(read);
    return () => {
      turn = -1;
      off();
    };
  }, [drafts]);
  return all;
}

/** What waits, runs and failed. */
export function useOutbox<H extends Handlers>(outbox: Outbox<H>): OutboxState {
  return useSyncExternalStore(outbox.subscribe, outbox.getState, outbox.getState);
}
