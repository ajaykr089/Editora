import { useCallback, useEffect, useState, type DependencyList } from "react";

export type Request<T> = { data: T | undefined; error: Error | undefined; loading: boolean; reload: () => void };

/**
 * Runs a request when the page opens and again when a dependency changes. An answer that arrives after a
 * newer request started is dropped, so a slow first search cannot overwrite a later one.
 * A data library (TanStack Query, SWR) does this and caching too; this keeps the starter small.
 */
export function useRequest<T>(load: () => Promise<T>, deps: DependencyList): Request<T> {
  const [state, setState] = useState<{ data?: T; error?: Error; loading: boolean }>({ loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let current = true;
    setState((previous) => ({ ...previous, loading: true, error: undefined }));
    load().then(
      (data) => current && setState({ data, loading: false }),
      (error: Error) => current && setState({ error, loading: false }),
    );
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { ...state, reload } as Request<T>;
}
