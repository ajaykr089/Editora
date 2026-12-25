/** What a request needs from a phone's network. */
interface PhoneRequest {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
  credentials?: string;
}

interface Part {
  done: boolean;
  value?: string;
}

/**
 * `fetch` that hands over the answer while it is being written. React Native's own waits for the whole answer, but its
 * XMLHttpRequest does not. The body gives text, decoded by the phone, and not bytes.
 */
export function streamingFetch(url: string, init: PhoneRequest = {}): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const { signal } = init;
    const waiting: Array<{ resolve: (part: Part) => void; reject: (error: unknown) => void }> = [];
    let read = 0;
    let state: 'open' | 'done' | 'failed' = 'open';
    let failure: unknown;
    let answered = false;

    const abort = () => {
      fail(Object.assign(new Error('The request was cancelled.'), { name: 'AbortError' }));
      request.abort();
    };
    const settle = () => signal?.removeEventListener('abort', abort);
    const next = (): Part | undefined => {
      const text = request.responseText ?? '';
      let end = text.length;
      // A character that came in half is read as a stand-in, and becomes right with the next piece.
      while (state === 'open' && end > read && /[\ufffd\ud800-\udbff]/.test(text[end - 1])) end -= 1;
      if (end > read) {
        const value = text.slice(read, end);
        read = end;
        return { done: false, value };
      }
      return state === 'done' ? { done: true } : undefined;
    };
    const serve = () => {
      while (waiting.length) {
        const part = state === 'failed' ? undefined : next();
        if (part) waiting.shift()!.resolve(part);
        else if (state === 'failed') waiting.shift()!.reject(failure);
        else return;
      }
    };
    const fail = (error: unknown) => {
      if (state !== 'open') return;
      state = 'failed';
      failure = error;
      settle();
      reject(error);
      serve();
    };
    const answer = () => {
      if (answered || !request.status) return;
      answered = true;
      resolve({
        ok: request.status >= 200 && request.status < 300,
        status: request.status,
        statusText: request.statusText ?? '',
        headers: { get: (name: string) => request.getResponseHeader(name) },
        body: {
          getReader: () => ({
            read: () => new Promise<Part>((done, failed) => {
              waiting.push({ resolve: done, reject: failed });
              serve();
            }),
            cancel: async () => {
              if (state === 'open') request.abort();
              state = 'done';
              read = Infinity;
              settle();
              serve();
            },
            releaseLock: () => undefined,
          }),
        },
        text: () => new Promise<string>((done, failed) => {
          const whole = () => (state === 'failed' ? failed(failure) : state === 'done' ? done(request.responseText ?? '') : setTimeout(whole, 20));
          whole();
        }),
      });
    };

    if (signal?.aborted) {
      abort();
      return;
    }
    signal?.addEventListener('abort', abort);
    request.open(init.method ?? 'GET', url);
    request.responseType = 'text';
    if (init.credentials) request.withCredentials = init.credentials === 'include';
    for (const [name, value] of Object.entries(init.headers ?? {})) request.setRequestHeader(name, value);
    // React Native sends the text in pieces only when somebody listens to one of these.
    request.onreadystatechange = () => {
      if (request.readyState >= 2) answer();
      if (request.readyState >= 3) serve();
    };
    request.onprogress = serve;
    request.onload = () => {
      answer();
      if (state === 'open') state = 'done';
      settle();
      serve();
    };
    request.onerror = () => fail(new TypeError('Network request failed'));
    request.ontimeout = () => fail(new TypeError('Network request timed out'));
    request.send(init.body);
  });
}
