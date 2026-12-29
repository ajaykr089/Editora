import { useEffect, useMemo, useRef } from 'react';
import { fetchOptions, type FormEngine, type LoadOptions } from './engine';

/** After a change, before options of a server are asked for. */
const PAUSE = 250;

/** Gets what is needed of the options of servers. Each address is asked once, also when several fields need it. Returns how to ask now. */
export function useOptions(engine: FormEngine, given: () => LoadOptions | undefined, wanted: (name: string) => boolean = () => true): () => void {
  const now = useRef({ given, wanted });
  now.current = { given, wanted };
  const load = useMemo(() => {
    const lists = new Map<string, Promise<unknown>>();
    const waiting = new Set<string>();
    return () => engine.missingOptions().forEach(({ id, at: _, ...request }) => {
      const key = `${request.name} ${request.url}`;
      const mine = `${id} ${request.url}`;
      if (waiting.has(mine) || !now.current.wanted(request.name)) return;
      waiting.add(mine);
      if (!lists.has(key)) lists.set(key, Promise.resolve().then(() => (now.current.given() ?? fetchOptions)(request)));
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
  return load;
}
