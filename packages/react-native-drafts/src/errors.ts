/** An error that trying again does not help. Throw it in a handler, and the job waits for the user. */
export function permanent(message: string): Error {
  return Object.assign(new Error(message), { permanent: true });
}

interface ResponseLike {
  ok: boolean;
  status: number;
  headers?: { get(name: string): string | null };
}

/**
 * Throws what fits the answer of a server, and otherwise returns it. Answers that will not change, such as 400 or 413, are
 * not tried again. 401, 408, 425, 429 and all from 500 are, after the time in `Retry-After` when there is one.
 */
export function checkResponse<R extends ResponseLike>(response: R): R {
  if (response.ok) return response;
  const { status } = response;
  const after = response.headers?.get('retry-after');
  const seconds = after ? Number(after) : NaN;
  const wait = Number.isNaN(seconds) ? Date.parse(after ?? '') - Date.now() : seconds * 1000;
  throw Object.assign(new Error(`The server answered ${status}.`), {
    status,
    permanent: status >= 400 && status < 500 && ![401, 408, 425, 429].includes(status),
    ...(wait > 0 ? { retryAfter: wait } : {}),
  });
}

/** How `fetch` in React Native, Expo and browsers says that there is no connection. What iOS adds is in the language of the phone. */
export function isNetworkError(error: unknown): boolean {
  const { name, message, status } = (error ?? {}) as { name?: string; message?: string; status?: number };
  return status === undefined && name !== 'AbortError' && /^fetch failed|network request failed|network request timed out|network error|failed to fetch|load failed|internet connection|unable to resolve host|could not connect to the server|unable to connect/i.test(String(message));
}
