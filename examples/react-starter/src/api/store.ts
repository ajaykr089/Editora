// A stand-in for your backend. Everything under src/api keeps its data in localStorage and answers after
// a short delay, like a network call would, so the pages show their loading states. Replace the bodies
// of the exported functions with fetch() calls to your server; the pages only use what is exported.

const PREFIX = "editora-starter.";

export function read<T>(key: string, fallback: () => T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw != null) return JSON.parse(raw) as T;
  } catch {
    // Unreadable or blocked storage: start again from the sample data.
  }
  const value = fallback();
  write(key, value);
  return value;
}

export function write<T>(key: string, value: T): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage is full or blocked (private mode): the change lasts until the page is reloaded.
  }
}

export function remove(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    // Nothing to do.
  }
}

/** Waits like a request would. */
export const latency = (ms = 250) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** An error a form can show next to its fields: `fields` maps a field name to its message. */
/** A message for each field the request got wrong, shown under that field. */
export type FieldErrors = Partial<Record<"name" | "email" | "password" | "terms" | "current" | "next" | "title" | "body" | "status", string>>;

export class ApiError extends Error {
  readonly status: number;
  readonly fields: FieldErrors;
  constructor(message: string, status = 400, fields: FieldErrors = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fields = fields;
  }
}

/** Puts every sample back: the orders, the posts, the workflow and the accounts. */
export function resetSampleData(): void {
  for (const key of ["orders", "posts", "workflow", "users", "session"]) remove(key);
}
