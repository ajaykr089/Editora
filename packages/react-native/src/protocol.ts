/** The messages between the native side and the editor page inside the WebView. Both sides import this file. */

export type BlockType =
  | 'paragraph'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'heading4'
  | 'heading5'
  | 'heading6'
  | 'code';

export type EditorCommand =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strikethrough'
  | 'clearFormatting'
  | 'paragraph'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'bulletList'
  | 'orderedList'
  | 'blockquote'
  | 'setLink'
  | 'removeLink'
  | 'undo'
  | 'redo'
  | 'toggleTrackChanges'
  | 'nextChange'
  | 'previousChange'
  | 'acceptChange'
  | 'rejectChange'
  | 'acceptAllChanges'
  | 'rejectAllChanges';

export interface LinkValue {
  url: string;
  /** The text to insert when nothing is selected. Defaults to the address. */
  text?: string;
}

/** The suggested change the caret is on. */
export interface TrackedChange {
  kind: 'insert' | 'delete' | 'split' | 'join' | 'format' | 'block' | 'block-delete';
  author: string;
  /** ISO time, or null when it was not recorded. */
  time: string | null;
  /** The text it touches, cut to 200 characters. */
  text: string;
}

export interface EditorState {
  focused: boolean;
  empty: boolean;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  block: BlockType;
  bulletList: boolean;
  orderedList: boolean;
  blockquote: boolean;
  /** The address of the link the caret is in. */
  link: string | null;
  trackChanges: boolean;
  /** How many suggestions the document holds. */
  changeCount: number;
  change: TrackedChange | null;
}

export const INITIAL_STATE: EditorState = {
  focused: false,
  empty: true,
  bold: false,
  italic: false,
  underline: false,
  strikethrough: false,
  block: 'paragraph',
  bulletList: false,
  orderedList: false,
  blockquote: false,
  link: null,
  trackChanges: false,
  changeCount: 0,
  change: null,
};

export interface TrackChangesOptions {
  /** The name recorded on each change. */
  author: string;
  /** Start with tracking on. A reviewer's changes are always tracked. */
  enabled?: boolean;
  role?: 'editor' | 'reviewer';
}

export interface PageConfig {
  html: string;
  editable: boolean;
  placeholder: string;
  theme: 'light' | 'dark';
  /** Report the content's height instead of filling the WebView. */
  autoHeight: boolean;
  trackChanges?: TrackChangesOptions;
}

export type ToPage =
  | { type: 'init'; config: PageConfig }
  | { type: 'command'; name: EditorCommand; value?: LinkValue }
  | { type: 'setHTML'; html: string }
  | { type: 'getHTML'; id: number }
  | { type: 'setEditable'; editable: boolean }
  | { type: 'focus' }
  | { type: 'blur' };

export type FromPage =
  /** The page is listening. It says this again after the system reloads it. */
  | { type: 'loaded' }
  | { type: 'ready' }
  | { type: 'state'; state: EditorState }
  | { type: 'change'; html: string }
  | { type: 'html'; id: number; html: string }
  | { type: 'height'; height: number }
  | { type: 'link'; url: string }
  | { type: 'error'; message: string };

export function parseFromPage(data: unknown): FromPage | null {
  if (typeof data !== 'string') return null;
  try {
    const message = JSON.parse(data);
    return message && typeof message === 'object' && typeof message.type === 'string' ? (message as FromPage) : null;
  } catch {
    return null;
  }
}

/** The script that hands `message` to the page. */
export function scriptFor(message: ToPage): string {
  // U+2028 and U+2029 are fine in JSON but end a line in the JavaScript of older WebViews.
  const json = JSON.stringify(message).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return `window.__editora && window.__editora.receive(${json}); true;`;
}
