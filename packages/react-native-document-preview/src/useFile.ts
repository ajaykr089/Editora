import { useEffect, useRef, useState } from 'react';
import { loadFile, type LoadedFile } from './load';
import { PreviewError, type DocumentSource } from './types';

interface Options {
  maxSize: number;
  onProgress?: (part: number | null) => void;
  onError?: (error: PreviewError) => void;
}
interface State {
  /** Of the source this is about. */
  key?: unknown;
  file?: LoadedFile & { id: number };
  error?: PreviewError;
}
let ids = 0;

/** An address written as an object is a new object each time the app draws, and is still the same file. */
function keyOf(source: DocumentSource): unknown[] {
  if (typeof source === 'string') return [source];
  if ('uri' in source) return [JSON.stringify([source.uri, source.headers ?? {}, source.name, source.type])];
  return ['base64' in source ? source.base64 : source.data, source.name, source.type];
}

/** Loads a file, and again when it is another one or `retry` is called. */
export function useFile(source: DocumentSource, options: Options): State & { progress: number | null; retry: () => void } {
  const latest = useRef(options);
  latest.current = options;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({});
  const [progress, setProgress] = useState<number | null>(null);
  const [data, name, type] = keyOf(source);
  // One object for as long as it is the same file.
  const key = useRef<{ parts: unknown[] }>({ parts: [] });
  const parts = [data, name, type, attempt];
  if (parts.some((part, index) => part !== key.current.parts[index])) key.current = { parts };
  const current = key.current;

  useEffect(() => {
    let isOver = false;
    let opened: LoadedFile | undefined;
    setProgress(null);
    // Run again for the same file, as when a screen comes back that was put away: the file it had is closed.
    setState((now) => (now.key ? {} : now));
    const { file, cancel } = loadFile(source, {
      maxSize: latest.current.maxSize,
      onProgress: (part) => {
        if (isOver) return;
        latest.current.onProgress?.(part);
        // In steps people can see.
        setProgress(part === null ? null : Math.floor(part * 50) / 50);
      },
    });
    file.then(
      (loaded) => {
        if (isOver) return loaded.close();
        opened = loaded;
        return setState({ key: current, file: Object.assign(loaded, { id: (ids += 1) }) });
      },
      (cause: unknown) => {
        if (isOver) return;
        const error = cause instanceof PreviewError ? cause : new PreviewError('The file could not be read.', 'damaged', { cause });
        setState({ key: current, error });
        latest.current.onError?.(error);
      }
    );
    return () => {
      isOver = true;
      cancel();
      if (opened) opened.isOver = true;
      opened?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  const isNow = state.key === current;
  return { file: isNow ? state.file : undefined, error: isNow ? state.error : undefined, progress, retry: () => setAttempt((value) => value + 1) };
}
