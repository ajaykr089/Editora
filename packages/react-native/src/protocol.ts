/** The messages between the native side and the editor page inside the WebView. Both sides import this file. */
import type { CommentThread } from './comments';
import type { PickedImage } from './images';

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
  | 'checklist'
  | 'toggleChecked'
  | 'setTextColor'
  | 'setHighlight'
  | 'align'
  | 'indent'
  | 'outdent'
  | 'blockquote'
  | 'insertImage'
  | 'updateImage'
  | 'removeImage'
  | 'moveImageUp'
  | 'moveImageDown'
  | 'deselectImage'
  /** Opens the selected picture for cropping and turning: `state.crop`. The `Crop` commands are for the one that is open. */
  | 'cropImage'
  /** Back to the picture as it was before it was cropped: `state.image.canRestore`. */
  | 'restoreImage'
  /** Keeps the picture as it is while another, or a cropped one, is being stored in its place. */
  | 'cancelImageChange'
  | 'setCropShape'
  | 'rotateCropLeft'
  | 'rotateCropRight'
  | 'flipCrop'
  | 'flipCropVertical'
  | 'applyCrop'
  | 'cancelCrop'
  /** A video by its address, or one of YouTube or Vimeo, which becomes their player. */
  | 'insertVideo'
  /** A recording by its address. */
  | 'insertAudio'
  | 'insertFile'
  /** Of the selected video, player, recording or file: `state.media`. */
  | 'updateMedia'
  | 'removeMedia'
  | 'moveMediaUp'
  | 'moveMediaDown'
  | 'deselectMedia'
  /** Keeps the video or file as it is while another is being stored in its place. */
  | 'cancelMediaChange'
  /** Plays the selected video or recording over the text: `state.playing`. */
  | 'playMedia'
  | 'stopMedia'
  | 'insertTable'
  | 'addRowAbove'
  | 'addRowBelow'
  | 'addColumnLeft'
  | 'addColumnRight'
  | 'deleteRow'
  | 'deleteColumn'
  | 'deleteTable'
  | 'toggleHeaderRow'
  | 'toggleHeaderColumn'
  | 'mergeRight'
  | 'mergeDown'
  | 'splitCell'
  /** The column the caret is in, a little at a time. */
  | 'narrowColumn'
  | 'widenColumn'
  | 'setColumnWidth'
  /** As wide as the screen, each column in proportion. */
  | 'fitTable'
  /** Every column as wide as its text needs again. */
  | 'resetTableSize'
  | 'nextCell'
  | 'previousCell'
  | 'startMention'
  | 'insertMention'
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

/** The commands that need nothing more said. */
export type PlainCommand = Exclude<EditorCommand, 'setLink' | 'insertMention' | 'insertImage' | 'updateImage' | 'insertVideo' | 'insertAudio' | 'insertFile' | 'updateMedia' | 'insertTable' | 'setColumnWidth' | 'setTextColor' | 'setHighlight' | 'align' | 'setCropShape'>;

export interface LinkValue {
  url: string;
  /** The text to insert when nothing is selected. Defaults to the address. */
  text?: string;
}

export interface ImageValue {
  /** An `https:` address, or a `data:image/…` one, which makes the document as large as the picture. */
  url: string;
  /** What the picture shows, for people who cannot see it. '' when it only decorates. */
  alt: string;
  /** In pixels. A picture is never wider than the editor. */
  width?: number;
  align?: ImageAlign;
  caption?: string;
}

export type ImageAlign = 'left' | 'center' | 'right';
/** Shares of the editor's width, or as wide as the picture is and the editor allows. */
export type ImageSize = 'small' | 'medium' | 'large' | 'full';

/** Changes to the selected picture. An empty `caption` takes it away. */
export interface ImageUpdate {
  url?: string;
  alt?: string;
  align?: ImageAlign;
  size?: ImageSize;
  caption?: string;
}

/** The picture the user tapped. */
export interface ImageState {
  /** Of a photo that is not stored yet, or whose replacement is not: for `editor.retryUpload(id)`. */
  id: string | null;
  status: 'ready' | 'uploading' | 'failed';
  /** From 0 to 1. */
  progress: number;
  /** null while it uploads, and for a picture that is in the document itself. */
  url: string | null;
  alt: string;
  caption: string;
  align: ImageAlign;
  /** null for a width set by hand. */
  size: ImageSize | null;
  canMoveUp: boolean;
  canMoveDown: boolean;
  /** The picture is in the document, and what is being stored is to take its place. */
  replaces: boolean;
  /** Not a picture of a gallery. */
  canComment: boolean;
  /** Not a GIF: it would stop moving. */
  canCrop: boolean;
  /** It was cropped, and the picture it was before is still where it was stored. */
  canRestore: boolean;
}

export interface VideoValue {
  /** An `https:` address of a video file, or the address of a YouTube or Vimeo page. */
  url: string;
  /** How large it was filmed, for its shape. */
  width?: number;
  height?: number;
  align?: ImageAlign;
}

export interface AudioValue {
  /** An `https:` address, or a `data:audio/…` one, which makes the document as large as the recording. */
  url: string;
  align?: ImageAlign;
}

export interface FileValue {
  /** An `https:` address. */
  url: string;
  name: string;
  /** In bytes. */
  size?: number;
  /** For example `application/pdf`. */
  type?: string;
}

/** `player` is YouTube's or Vimeo's. A `file` is a link with a name. */
export type MediaKind = 'video' | 'player' | 'audio' | 'file';

/** Changes to the selected video, recording or file. An empty `caption` takes it away. */
export interface MediaUpdate {
  /**
   * The address of another one, to take its place: it keeps the size, the side and the caption. For a video, also that of
   * a YouTube or Vimeo page. A file needs its new `name` too.
   */
  url?: string;
  align?: ImageAlign;
  size?: ImageSize;
  caption?: string;
  /** What it is, for people who cannot see it. Not for a file, which has its name. */
  description?: string;
  /** Of a file. */
  name?: string;
}

/** The video, recording or file the user tapped. */
export interface MediaState {
  kind: MediaKind;
  /** While it is not stored: for `editor.retryUpload(id)`. */
  id: string | null;
  status: 'ready' | 'uploading' | 'failed';
  /** From 0 to 1. */
  progress: number;
  /** Where to watch or open it. null while it uploads. */
  url: string | null;
  /** Of a file, and of the others while they upload. */
  name: string;
  /** Of a file, in bytes. */
  bytes: number | null;
  description: string;
  caption: string;
  align: ImageAlign;
  /** null for a width set by hand, and for what has none. */
  size: ImageSize | null;
  canMoveUp: boolean;
  canMoveDown: boolean;
  /** It is in the document, and what is being stored is to take its place. */
  replaces: boolean;
}

export type CropShape = 'free' | 'original' | '1:1' | '4:3' | '3:4' | '16:9' | '9:16';

export interface CropShapeValue {
  shape: CropShape;
}

/** The picture that is open for cropping. */
export interface CropState {
  /** `failed` when the picture could not be opened. */
  status: 'loading' | 'ready' | 'saving' | 'failed';
  shape: CropShape;
  /** What the picture will measure, in pixels. */
  width: number;
  height: number;
  changed: boolean;
}

export interface ColorValue {
  /** Any CSS colour, such as `#b91c1c`. null takes the colour off. */
  color: string | null;
}

export type TextAlign = 'left' | 'center' | 'right' | 'justify';

export interface AlignValue {
  /** null leaves the paragraph to the side its text runs from. */
  align: TextAlign | null;
}

export interface TableValue {
  rows: number;
  columns: number;
  /** Defaults to true. */
  headerRow?: boolean;
}

export interface ColumnWidthValue {
  /** In pixels, at least 48. No column gets wider than the text is. */
  width: number;
}

/** The table cell the caret is in. */
export interface TableState {
  /** From 1. */
  row: number;
  column: number;
  rows: number;
  columns: number;
  headerRow: boolean;
  headerColumn: boolean;
  canMergeRight: boolean;
  canMergeDown: boolean;
  canSplit: boolean;
  /** The width the column was given, in pixels. null while it goes by its text. */
  columnWidth: number | null;
  /** Whether anything in the table was given a size. */
  sized: boolean;
}

/** A comment, as far as the document knows it. */
export interface CommentMark {
  id: string;
  resolved: boolean;
  /** What it is on, when that is not text. */
  object?: MediaKind | 'image';
}

/** A photo, a video, a recording or a file that is on its way. */
export interface NewImage {
  id: string;
  /** Defaults to `image`. */
  kind?: 'image' | 'video' | 'audio' | 'file';
  name?: string;
  /** In bytes. */
  size?: number;
  type?: string;
  preview: string | null;
  width?: number;
  height?: number;
}

/** Someone, or something, the text can name. The same as the web editor's mentions. */
export interface MentionValue {
  /** What your server knows them by. Kept in the HTML as `data-mention-id`. */
  id: string;
  label: string;
  /** What stands in the text, when it is not the trigger and the label. */
  value?: string;
  /** Defaults to the one that was typed, or to the first one there is. */
  trigger?: string;
}

/** The mention being typed: `@pri` gives the query `pri`. */
export interface MentionQuery {
  trigger: string;
  query: string;
}

/** The suggested change the caret is on. */
export interface TrackedChange {
  kind: 'insert' | 'delete' | 'split' | 'join' | 'format' | 'block' | 'block-delete';
  author: string;
  /** ISO time, or null when it was not recorded. */
  time: string | null;
  /** The text it touches, cut to 200 characters. */
  text: string;
  /** What it is about, when that is more than text. */
  object: 'picture' | 'video' | 'audio' | 'file' | 'table' | 'row' | 'column' | null;
}

export interface EditorState {
  /** Whether the text can be changed. Not while the editor is read-only, or a shared document is not there yet. */
  editable: boolean;
  focused: boolean;
  empty: boolean;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  block: BlockType;
  bulletList: boolean;
  orderedList: boolean;
  checklist: boolean;
  /** Whether the checklist item the caret is in is ticked. */
  checked: boolean;
  blockquote: boolean;
  /** As #rrggbb. null when the text has the colour of the document. */
  color: string | null;
  highlight: string | null;
  /** A paragraph with no alignment of its own has that of the side its text runs from. */
  align: TextAlign | null;
  /** The address of the link the caret is in. */
  link: string | null;
  trackChanges: boolean;
  /** How many suggestions the document holds. */
  changeCount: number;
  change: TrackedChange | null;
  /** The picture that is selected. */
  image: ImageState | null;
  /** The video, recording or file that is selected. */
  media: MediaState | null;
  /** A video or a recording is open over the text. */
  playing: boolean;
  /** While the selected picture is being cropped. */
  crop: CropState | null;
  /** The table the caret is in. */
  table: TableState | null;
  /** The mention being typed before the caret. */
  mention: MentionQuery | null;
  /** The id of the comment on what is selected, or on the text the caret is in. */
  comment: string | null;
  /** How many photos, videos, recordings and files are being stored, cropped photos too. Wait for 0 before you close the editor: they are not in the HTML yet. */
  uploading: number;
}

export const INITIAL_STATE: EditorState = {
  editable: true,
  focused: false,
  empty: true,
  bold: false,
  italic: false,
  underline: false,
  strikethrough: false,
  block: 'paragraph',
  bulletList: false,
  orderedList: false,
  checklist: false,
  checked: false,
  blockquote: false,
  color: null,
  highlight: null,
  align: null,
  link: null,
  trackChanges: false,
  changeCount: 0,
  change: null,
  image: null,
  media: null,
  playing: false,
  crop: null,
  table: null,
  mention: null,
  comment: null,
  uploading: 0,
};

export interface TrackChangesOptions {
  /** The name recorded on each change. */
  author: string;
  /** Start with tracking on. A reviewer's changes are always tracked. */
  enabled?: boolean;
  role?: 'editor' | 'reviewer';
}

/** What can change while the editor runs. */
export interface PageOptions {
  editable: boolean;
  placeholder: string;
  theme: 'light' | 'dark';
  /** What a screen reader calls the editor. */
  label: string;
  /** Styles for the document, after the editor's own. */
  css: string;
  /** The characters that begin a mention, one after another: `@#`. Empty when there are no mentions. */
  mentionTriggers: string;
  /** The text size set on the phone, 1 being normal. Android's WebView applies it by itself. */
  fontScale: number;
  /** The document is one that several people write in: it is read-only until it is there. */
  shared: boolean;
}

/** What someone may do in a shared document: read, suggest and comment, or edit. */
export type CollaborationRole = 'viewer' | 'reviewer' | 'editor';

export interface SharedDocument {
  /** Counts the times a room was entered. What the page says about an earlier one no longer matters. */
  session: number;
  room: string;
  role: CollaborationRole;
  user: { name: string; color: string };
  /** What the server may not have yet, from a page that has ended since. */
  state: string | null;
}

export interface PageConfig extends PageOptions {
  html: string;
  /** Counts the documents the app has loaded. A report of a change says which one it is about. */
  document: number;
  /** Report the content's height instead of filling the WebView. */
  autoHeight: boolean;
  trackChanges?: TrackChangesOptions;
}

export type CommandValue = LinkValue | MentionValue | ImageValue | ImageUpdate | VideoValue | AudioValue | FileValue | MediaUpdate | TableValue | ColumnWidthValue | ColorValue | AlignValue | CropShapeValue;

export type ToPage =
  | { type: 'init'; config: PageConfig }
  | { type: 'command'; name: EditorCommand; value?: CommandValue }
  | { type: 'setHTML'; html: string; document: number }
  /** The same document with other text, as a step for Undo. Not when it is no longer the one in `from`. */
  | { type: 'replaceHTML'; id: number; html: string; from?: string }
  | { type: 'getHTML'; id: number }
  | { type: 'addImages'; images: NewImage[] }
  | { type: 'imageProgress'; id: string; progress: number }
  | { type: 'imageDone'; id: string; url: string | null; alt: string }
  | { type: 'imageFailed'; id: string }
  /** One is on its way to take the place of the selected one, whatever is selected by then. `kind` defaults to `image`. */
  | { type: 'holdImage'; id: string; kind?: NewImage['kind'] }
  /** `alt` is null for the same picture cropped: what it shows is still the same. */
  | { type: 'replaceImage'; id: string; url: string | null; data: string | null; alt: string | null }
  | { type: 'replaceMedia'; id: string; item: NewImage; url: string }
  | { type: 'picture'; url: string; data: string | null }
  | { type: 'configure'; options: Partial<PageOptions> }
  /** Which comments the app has. The document has to follow it in those in `set`, as a step for Undo when `record` is set. */
  | {
      type: 'comments';
      seq: number;
      known: Array<{ id: string; anchorId?: string }>;
      set: Array<CommentMark & { removed?: boolean }>;
      record: boolean;
    }
  /** Remembers the selection for a comment, which `addComment` then puts there. */
  | { type: 'startComment' }
  | { type: 'cancelComment' }
  | { type: 'addComment'; id: string; anchorId: string }
  | { type: 'showComment'; id: string | null }
  /** Enters a room. The page asks for a connection with `socketOpen`: it has no access to the network itself. */
  | { type: 'collaborate'; document: SharedDocument }
  | { type: 'socket'; id: number; event: 'open' }
  | { type: 'socket'; id: number; event: 'message'; data: string }
  | { type: 'socket'; id: number; event: 'close'; code: number; reason: string }
  /** Comments the user has changed, for the others. `before`: as the app had them, where it did. */
  | { type: 'threads'; set: CommentThread[]; removed: string[]; before: CommentThread[] }
  | { type: 'focus' }
  | { type: 'blur' };

export type FromPage =
  /** The page is listening. It says this again after the system reloads it. */
  | { type: 'loaded' }
  | { type: 'ready' }
  | { type: 'state'; state: EditorState }
  | { type: 'change'; html: string; document: number }
  | { type: 'html'; id: number; html: string }
  | { type: 'replaced'; id: number; done: boolean }
  | { type: 'height'; height: number }
  | { type: 'link'; url: string }
  | { type: 'mention'; id: string; text: string }
  /** Those in the document, in its order. `seq` is that of the last `comments` it has taken in. */
  | { type: 'comments'; document: number; seq: number; marks: CommentMark[] }
  | { type: 'commentStarted'; quote: string; object?: CommentMark['object'] }
  /** The button without a selection, or a tap on commented text in a read-only editor. */
  | { type: 'commentPressed'; id: string | null }
  | { type: 'commentAdded'; id: string; placed: boolean }
  | { type: 'imageCancelled'; id: string }
  | { type: 'imagePasted'; image: PickedImage }
  /** The cropped picture, to be stored. */
  | { type: 'imageEdited'; id: string; image: PickedImage }
  /** The page may show this one but not read it. */
  | { type: 'pictureNeeded'; url: string }
  | { type: 'socketOpen'; id: number; session: number }
  | { type: 'socketSend'; id: number; data: string }
  | { type: 'socketClose'; id: number }
  /** `code` is the server's reason to end the connection for good. */
  | { type: 'collaboration'; session: number; status: 'connecting' | 'connected' | 'offline' | 'stopped'; people: Array<{ id: string; name: string; color: string }>; code: number; reason: string }
  /** The document with what the server may not have yet. null when it has everything. */
  | { type: 'documentState'; session: number; state: string | null }
  /** Comments others have changed. `first`: all there are, as the room is entered. */
  | { type: 'threads'; session: number; first: boolean; set: CommentThread[]; removed: string[] }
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
