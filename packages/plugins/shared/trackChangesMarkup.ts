/**
 * The markup of tracked changes, shared by the track-changes plugin and the plugins that edit text in code (find and
 * replace), so a change they make shows up, is accepted and is rejected like a typed one.
 *
 * Plugins can be bundled apart (each `@editora/plugin-*` package has its own copy of this file), so they cannot share
 * state in memory: the track-changes plugin writes it on the content element instead.
 * - `data-track-changes="true"`: changes are being tracked.
 * - `data-track-author`: who makes them.
 * - `data-track-timestamps="false"`: leave the time off the markers.
 */

export const TRACK_INSERT_SELECTOR = '.rte-track-insert[data-track-change="insert"]';
export const TRACK_DELETE_SELECTOR = '.rte-track-delete[data-track-change="delete"]';

export interface TrackChangeMeta {
  author: string;
  /** ISO time, or '' to leave it off. */
  timestamp: string;
}

/** The author and time for a change in `content`, or null when changes there are not being tracked. */
export function trackedChangeMeta(content: Element): TrackChangeMeta | null {
  if (content.getAttribute('data-track-changes') !== 'true') return null;
  return {
    author: content.getAttribute('data-track-author')?.trim() || 'system',
    timestamp: content.getAttribute('data-track-timestamps') === 'false' ? '' : new Date().toISOString(),
  };
}

function marker(doc: Document, kind: 'insert' | 'delete', meta: TrackChangeMeta): HTMLSpanElement {
  const span = doc.createElement('span');
  span.className = kind === 'insert' ? 'rte-track-insert' : 'rte-track-delete';
  span.setAttribute('data-track-change', kind);
  span.setAttribute('contenteditable', 'false');
  span.setAttribute('data-track-author', meta.author);
  if (meta.timestamp) span.setAttribute('data-track-time', meta.timestamp);
  return span;
}

/** A marker for inserted text. */
export function createTrackInsertMarker(doc: Document, text: string, meta: TrackChangeMeta): HTMLSpanElement {
  const span = marker(doc, 'insert', meta);
  span.appendChild(doc.createTextNode(text));
  return span;
}

/** A marker that keeps deleted content on show until the change is accepted. */
export function createTrackDeleteMarker(doc: Document, content: DocumentFragment, meta: TrackChangeMeta): HTMLSpanElement {
  const span = marker(doc, 'delete', meta);
  span.appendChild(content);
  return span;
}
