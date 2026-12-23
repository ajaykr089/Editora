/**
 * The server reads documents the way the editor does: it renders the shared Yjs document to HTML with the
 * collaboration plugin's own renderer and reads suggestions with the track-changes plugin's own code. Both expect
 * a browser DOM, so outside a browser this installs linkedom's (small, no native parts, runs on Workers too) as
 * the globals they use. In a browser, or under jsdom in tests, the existing DOM is used.
 *
 * linkedom is loaded with import() when first needed, not at start-up: importing this package only to sign tokens
 * never loads it, and import() reaches its ES module build from CommonJS too (its CommonJS build needs Node 20.19+).
 */

const GLOBALS = [
  'window',
  'document',
  'Node',
  'Element',
  'HTMLElement',
  'HTMLTemplateElement',
  'Text',
  'Comment',
  'DocumentFragment',
  'DOMParser',
  'NodeFilter',
  'Range',
  'Event',
  'CustomEvent'
] as const;

let ready: Document | null = null;
let loading: Promise<Document> | null = null;

function nativeDocument(): Document | null {
  const g = globalThis as Record<string, unknown>;
  return typeof g.document === 'object' && g.document && typeof g.DOMParser === 'function' ? (g.document as Document) : null;
}

/** Loads the DOM the server renders documents with. Room does this before it handles anything. */
export function prepareServerDom(): Promise<Document> {
  if (ready) return Promise.resolve(ready);
  const native = nativeDocument();
  if (native) return Promise.resolve((ready = native));
  loading ??= import('linkedom').then(({ parseHTML }) => {
    const { window, document } = parseHTML('<!doctype html><html><head></head><body></body></html>') as unknown as {
      window: Record<string, unknown>;
      document: Document;
    };
    const g = globalThis as Record<string, unknown>;
    // linkedom has no splitText, which suggesting changes (the track-changes plugin's diffing) uses.
    const text = (window.Text as { prototype?: Record<string, unknown> } | undefined)?.prototype;
    if (text && typeof text.splitText !== 'function') {
      text.splitText = function splitText(this: Text, offset: number): Text {
        if (offset < 0 || offset > this.data.length) throw new RangeError('offset is outside the text');
        const tail = this.ownerDocument.createTextNode(this.data.slice(offset));
        this.data = this.data.slice(0, offset);
        this.parentNode?.insertBefore(tail, this.nextSibling);
        return tail;
      };
    }
    for (const name of GLOBALS) {
      if (g[name] !== undefined) continue;
      const value = name === 'window' ? window : name === 'document' ? document : window[name];
      if (value !== undefined) g[name] = value;
    }
    ready = document;
    return document;
  });
  return loading;
}

/** The document server-side rendering creates nodes in. */
export function serverDocument(): Document {
  if (ready) return ready;
  const native = nativeDocument();
  if (native) return (ready = native);
  throw new Error('@editora/collab-server: the server DOM is not loaded yet. Await prepareServerDom() before checking updates (Room does this itself).');
}
