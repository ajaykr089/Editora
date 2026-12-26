import { useCallback, useEffect, useRef, useState } from 'react';

/** What your picker or recorder gives. Only `uri` is needed. */
export interface PickedFile {
  uri: string;
  name?: string;
  /** Such as `image/jpeg`. Pictures get a preview. */
  type?: string;
  /** In bytes. */
  size?: number;
  width?: number;
  height?: number;
  /** Of a recording, in seconds. */
  duration?: number;
}

export interface Attachment<Uploaded = unknown> extends PickedFile {
  id: string;
  name: string;
  /** What `upload` returned. */
  uploaded?: Uploaded;
}

export interface Item extends Attachment {
  status: 'uploading' | 'ready' | 'failed';
  /** 0 to 1, once it is known. */
  progress?: number;
}

export type Upload<Uploaded = unknown> = (file: Attachment, options: { signal: AbortSignal; onProgress: (part: number) => void }) => Promise<Uploaded>;

let count = 0;
const nameOf = ({ name, uri }: PickedFile): string => {
  if (name) return name;
  const last = uri.split(/[?#]/)[0].split('/').pop() ?? '';
  try {
    return decodeURIComponent(last) || 'file';
  } catch {
    return last;
  }
};

/** The files in the box, and their uploads. */
export function useAttachments(upload: Upload | undefined, onFailed: (file: Item) => void) {
  const [items, setItems] = useState<Item[]>([]);
  const now = useRef<Item[]>(items);
  const running = useRef(new Map<string, AbortController>());
  const latest = useRef({ upload, onFailed });
  latest.current = { upload, onFailed };

  const change = useCallback((next: Item[]) => {
    now.current = next;
    setItems(next);
  }, []);
  const patch = useCallback((id: string, part: Partial<Item>) => change(now.current.map((item) => (item.id === id ? { ...item, ...part } : item))), [change]);

  const start = useCallback(
    async (item: Item) => {
      const send = latest.current.upload;
      if (!send) return;
      const control = new AbortController();
      running.current.set(item.id, control);
      const alive = () => running.current.get(item.id) === control;
      try {
        const { status: _status, progress: _progress, ...file } = item;
        const uploaded = await send(file, {
          signal: control.signal,
          onProgress: (part) => {
            // In whole percents, so that a chatty upload does not draw the box a thousand times.
            const progress = Math.round(Math.min(1, Math.max(0, part)) * 100) / 100;
            if (alive() && Number.isFinite(progress) && now.current.find(({ id }) => id === item.id)?.progress !== progress) patch(item.id, { progress });
          },
        });
        if (alive()) patch(item.id, { status: 'ready', uploaded, progress: undefined });
      } catch {
        if (!alive()) return;
        patch(item.id, { status: 'failed', progress: undefined });
        latest.current.onFailed(item);
      } finally {
        if (alive()) running.current.delete(item.id);
      }
    },
    [patch]
  );

  const stop = useCallback((id: string) => {
    const control = running.current.get(id);
    running.current.delete(id);
    control?.abort();
  }, []);

  useEffect(() => {
    const all = running.current;
    return () => Array.from(all.keys()).forEach(stop);
  }, [stop]);

  return {
    items,
    now,
    add: useCallback(
      (files: PickedFile[]) => {
        const added = files.map((file): Item => ({ ...file, id: `file-${(count += 1)}`, name: nameOf(file), status: latest.current.upload ? 'uploading' : 'ready' }));
        change([...now.current, ...added]);
        added.forEach((item) => void start(item));
      },
      [change, start]
    ),
    remove: useCallback(
      (id: string) => {
        stop(id);
        change(now.current.filter((item) => item.id !== id));
      },
      [change, stop]
    ),
    retry: useCallback(
      (id: string) => {
        patch(id, { status: 'uploading', progress: undefined });
        const item = now.current.find((one) => one.id === id);
        if (item) void start(item);
      },
      [patch, start]
    ),
    clear: useCallback(() => {
      now.current.forEach(({ id }) => stop(id));
      change([]);
    }, [change, stop]),
    /** After a message was not sent. These are uploaded already. */
    putBack: useCallback((old: Item[]) => change([...old, ...now.current]), [change]),
  };
}
