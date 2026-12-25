export type Bytes = Uint8Array | ArrayBuffer;

/** A picture turned into PNG or JPEG, and the size to show it at if that is not its size in pixels. */
export type ConvertedImage = Bytes | { data: Bytes; width?: number; height?: number };

export interface ImageOptions {
  /**
   * Gives the bytes of a picture, for addresses only your app can read, such as `file:` or ones that need a sign-in.
   * Return undefined for the rest: `data:` and web addresses are read without it.
   */
  loadImage?: (src: string) => Promise<Bytes | undefined>;
  /** Turns a picture the file cannot hold (WebP, HEIC, GIF in a PDF...) into PNG or JPEG. `./expo-images` has one ready. */
  convertImage?: (data: Uint8Array, type: string) => Promise<ConvertedImage | undefined>;
}

/** Text for the left, the middle and the right. `{page}` and `{pages}` become the page number and the number of pages. */
export interface PageCorners {
  left?: string;
  center?: string;
  right?: string;
}

export interface PageOptions {
  /** Shown by readers as the document's title. By default the first heading. */
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string[];
  /** The document's language, such as `en-US`. Screen readers pick a voice by it. */
  lang?: string;
  /** `a4` (the default), `letter`, or a size in points (1/72 inch). */
  page?: 'a4' | 'letter' | { width: number; height: number };
  /** In points: one number for all sides, or each side. By default 72, one inch. */
  margin?: number | { top?: number; right?: number; bottom?: number; left?: number };
  header?: string | PageCorners;
  footer?: string | PageCorners;
  /** "Page 1 of 3" in the middle of the footer. */
  pageNumbers?: boolean;
  /** The size of the body text in points. By default 11. */
  fontSize?: number;
  /** Relative links and pictures (`/pricing`) are looked up from this address. */
  baseUrl?: string;
  /** The date written in the file. */
  date?: Date;
}

export interface ExportOptions {
  /** The name of the file, with or without its ending. By default made from the title. */
  fileName?: string;
}

/** A comment thread, as the Editora editors keep them. */
export interface CommentThreadInput {
  id: string;
  anchorId?: string;
  author?: string | { name: string };
  text: string;
  createdAt?: string;
  resolved?: boolean;
  replies?: ReadonlyArray<{ author?: string | { name: string }; text: string; createdAt?: string }>;
}

export interface WordExportOptions extends ExportOptions, PageOptions, ImageOptions {
  /** The body font. By default Calibri. */
  font?: string;
  /** The editor's comments. Each is put on the text it is about. */
  comments?: readonly CommentThreadInput[];
}

/** The bytes of a .ttf or .otf file, or of one font in a .ttc collection. */
export type FontFile = Bytes | { data: Bytes; index?: number };

export interface FontFamily {
  regular: FontFile;
  bold?: FontFile;
  italic?: FontFile;
  boldItalic?: FontFile;
}

export interface PdfFonts {
  /** Used for the text instead of `font`. */
  body?: FontFamily;
  /** Used for code instead of Courier. */
  code?: FontFamily;
  /** Tried in order for letters the other fonts do not have. */
  fallback?: Array<FontFile | FontFamily>;
  /** Asked only when letters are missing, with the names of their scripts (`Cyrillic`, `Greek`), so that a big font is read when needed. */
  load?: (missing: { scripts: string[]; text: string }) => Promise<FontFile | FontFamily | Array<FontFile | FontFamily> | undefined>;
}

export interface PdfExportOptions extends ExportOptions, PageOptions, ImageOptions {
  /** One of the fonts every PDF reader has. By default Helvetica. They hold Western letters only: see `fonts`. */
  font?: 'Helvetica' | 'Times' | 'Courier';
  fonts?: PdfFonts;
  /** The height of a line, times the size of its text. By default 1.35. */
  lineHeight?: number;
}

export interface DocumentFile {
  name: string;
  mimeType: string;
  data: Uint8Array;
  /** What the file could not hold, in plain sentences. */
  warnings: string[];
}

export interface PdfFile extends DocumentFile {
  pageCount: number;
  /** Text that cannot be read in this file. Ask before sharing it when a list is not empty. */
  unreadable: {
    /** Letters no font had. They are written as "?". */
    missing: string[];
    /** Scripts whose letters should join or combine, and do not, such as Devanagari. */
    unshaped: string[];
    /** Right-to-left scripts, written from left to right. */
    reversed: string[];
  };
}

export type ImportFormat = 'word' | 'markdown' | 'html' | 'text';

export interface ImportedImage {
  data: Uint8Array;
  contentType: string;
  alt?: string;
}

export interface WordImportOptions {
  /** Keep or upload a picture from the file, and return its address. By default it is put in the HTML as a `data:` address. */
  saveImage?: (image: ImportedImage) => string | Promise<string>;
  /** Changes tracked in Word: read as if accepted (the default) or rejected. */
  trackedChanges?: 'accept' | 'reject';
  /** Keep colors, sizes, fonts and alignment. By default true. */
  formatting?: boolean;
  /** Read comments, and mark the text they are about. By default true. */
  comments?: boolean;
  /**
   * Ids of comments your document has already. Every Word file numbers its comments from 0, so without this a second
   * file's comments take the place of the first one's.
   */
  takenCommentIds?: Iterable<string>;
  /** The largest file read, in bytes. By default 50 MB. */
  maxSize?: number;
  /** The most bytes it may unpack to. By default 200 MB. */
  maxUncompressedSize?: number;
}

export interface ImportOptions extends WordImportOptions {
  /** What the file is. By default found out from its content, type and name. */
  format?: ImportFormat;
}

export interface CommentReply {
  id: string;
  author: { id?: string; name: string };
  text: string;
  createdAt: string;
}

/** Give the list to the editor's comments, together with the HTML. */
export interface CommentThread extends CommentReply {
  anchorId?: string;
  quote?: string;
  resolved: boolean;
  replies: CommentReply[];
}

export interface PageLayout {
  page: { width: number; height: number };
  margin: { top: number; right: number; bottom: number; left: number };
  header?: PageCorners;
  footer?: PageCorners;
}

export interface ImportedDocument {
  format: ImportFormat;
  /** For the editor or the viewer. Built from scratch: nothing in it can run. */
  html: string;
  /** What could not be kept, in plain sentences. */
  warnings: string[];
  /** Comments of a Word file. */
  comments: CommentThread[];
  /** The page of a Word file: `exportWord(html, { ...layout })` writes it again. */
  layout?: PageLayout;
}

export type DocumentErrorCode = 'unsupported' | 'protected' | 'too-large' | 'damaged';

/** A file that cannot be read. The message can be shown to people. */
export class DocumentError extends Error {
  readonly code: DocumentErrorCode;
  readonly cause?: unknown;

  constructor(message: string, code: DocumentErrorCode, cause?: unknown) {
    super(message);
    this.name = 'DocumentError';
    this.code = code;
    if (cause !== undefined) this.cause = cause;
  }
}

/** @internal */
export const NOT_READABLE = 'This kind of file cannot be imported. Choose a Word, Markdown, HTML or text file.';

/** @internal */
export const MAX_SIZE = 50 * 1024 * 1024;

/** @internal */
export const tooLarge = (limit: number): DocumentError => new DocumentError(`The file is larger than the ${Math.round((limit / 1024 / 1024) * 10) / 10} MB allowed.`, 'too-large');

/** @internal Runs a reader. Text nested thousands of levels deep, which nobody writes, overflows it: said in words, not as a RangeError. */
export function reading<T>(read: () => T): T {
  try {
    return read();
  } catch (error) {
    if (error instanceof RangeError) throw new DocumentError('The file could not be read: it may be damaged.', 'damaged', error);
    throw error;
  }
}
