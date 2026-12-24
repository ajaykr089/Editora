// The visitor's documents, kept in this browser. One entry per document, so two tabs that edit different
// documents never overwrite each other, plus a small index. When the browser refuses to store something (private
// mode, no space left) the document is kept in memory, and the caller is told so it can say it.

export type DocMeta = {
  id: string;
  /** Empty until the writer picks a name; the first heading is used until then. */
  name: string;
  /** What the list shows. */
  title: string;
  updated: number;
  /** The file used Windows line endings, so the download does too. */
  crlf?: boolean;
};

const PREFIX = "editora-markdown:";
export const INDEX_KEY = `${PREFIX}index`;
const ACTIVE_KEY = `${PREFIX}active`;
export const docKey = (id: string) => `${PREFIX}doc:${id}`;

const memory = new Map<string, string>();

function read(key: string): string | null {
  const kept = memory.get(key);
  if (kept !== undefined) return kept;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    memory.delete(key);
    return true;
  } catch {
    memory.set(key, value);
    return false;
  }
}

function drop(key: string) {
  memory.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing was stored.
  }
}

const isMeta = (v: unknown): v is DocMeta => {
  const d = v as DocMeta | null;
  return (
    !!d &&
    typeof d === "object" &&
    typeof d.id === "string" &&
    typeof d.name === "string" &&
    typeof d.title === "string" &&
    typeof d.updated === "number"
  );
};

/** Every stored document, the last edited first. */
export function listDocs(): DocMeta[] {
  try {
    const parsed: unknown = JSON.parse(read(INDEX_KEY) ?? "[]");
    return Array.isArray(parsed)
      ? parsed.filter(isMeta).sort((a, b) => b.updated - a.updated)
      : [];
  } catch {
    return [];
  }
}

export const readDoc = (id: string) => read(docKey(id));

/** Stores a document. False when it is only in memory. The index is read again first: another tab may have changed it. */
export function saveDoc(meta: DocMeta, text: string): boolean {
  const stored = write(docKey(meta.id), text);
  const others = listDocs().filter((d) => d.id !== meta.id);
  return write(INDEX_KEY, JSON.stringify([meta, ...others])) && stored;
}

export function removeDoc(id: string) {
  drop(docKey(id));
  write(INDEX_KEY, JSON.stringify(listDocs().filter((d) => d.id !== id)));
}

export const newId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Which document this tab had open. Kept per tab, so a reload returns to it. */
export function lastOpen(): string | null {
  try {
    return sessionStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}

export function rememberOpen(id: string) {
  try {
    sessionStorage.setItem(ACTIVE_KEY, id);
  } catch {
    // The last edited document opens instead.
  }
}
