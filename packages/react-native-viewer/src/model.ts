import type { Rgba } from './css';

export type Direction = 'ltr' | 'rtl';
export type Align = 'left' | 'center' | 'right' | 'justify';
/** What a suggestion (track changes) did to this piece. */
export type Change = 'insert' | 'delete' | 'change';

export interface Marks {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  script?: 'sup' | 'sub';
  color?: Rgba;
  background?: Rgba;
  /** In pixels, in a document whose normal text is 16. */
  size?: number;
  font?: 'mono' | 'serif';
  /** A merge tag: a placeholder such as {{first_name}}. */
  tag?: boolean;
  change?: Change;
}

export interface Mention {
  id: string;
  text: string;
}

/** What pressing a run of text does. Runs that share one target are one thing to press. */
export interface Target {
  link?: string;
  mention?: Mention;
  comment?: { id: string; resolved: boolean };
}

export interface TextRun {
  type: 'text';
  text: string;
  marks: Marks;
  target?: Target;
}
export interface FormulaRun {
  type: 'formula';
  formula: string;
  format: 'latex' | 'mathml';
  marks: Marks;
  target?: Target;
}
export type Run = TextRun | FormulaRun;

interface BlockBase {
  dir: Direction;
  /** Space before the block on the side it starts from, in pixels. */
  indent?: number;
  change?: Change;
}

export interface TextBlock extends BlockBase {
  type: 'text';
  /** 0 is a paragraph, 1 to 6 a heading. */
  level: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /** Empty for an empty line. */
  runs: Run[];
  align?: Align;
  /** A multiple of the text size. */
  lineHeight?: number;
}
export interface QuoteBlock extends BlockBase {
  type: 'quote';
  blocks: Block[];
}
export interface ListItem {
  /** "1.", "b.", "•"; empty for a list without markers and for a checklist. */
  marker: string;
  /** Set for an item of a checklist. */
  checked?: boolean;
  blocks: Block[];
  change?: Change;
}
export interface ListBlock extends BlockBase {
  type: 'list';
  ordered: boolean;
  items: ListItem[];
}
export interface CodeBlock extends BlockBase {
  type: 'code';
  text: string;
  language?: string;
}
export interface FormulaBlock extends BlockBase {
  type: 'formula';
  formula: string;
  format: 'latex' | 'mathml';
}
export interface Picture {
  /** Undefined when the address is missing or not one that may be loaded. */
  src?: string;
  alt: string;
  width?: number;
  height?: number;
  /** A share of the space there is, from 0 to 100. */
  widthPercent?: number;
  link?: string;
}
export interface ImageBlock extends BlockBase, Picture {
  type: 'image';
  align: 'left' | 'center' | 'right';
  caption?: Run[];
}
export interface GalleryBlock extends BlockBase {
  type: 'gallery';
  columns: number;
  images: Picture[];
  caption?: Run[];
}
export interface MediaBlock extends BlockBase {
  type: 'media';
  kind: 'video' | 'audio' | 'embed';
  src?: string;
  title: string;
  poster?: string;
  width?: number;
  height?: number;
  caption?: Run[];
}
export interface TableCell {
  header: boolean;
  row: number;
  column: number;
  rowSpan: number;
  columnSpan: number;
  blocks: Block[];
  background?: Rgba;
  change?: Change;
}
export interface TableBlock extends BlockBase {
  type: 'table';
  rows: number;
  columns: number;
  cells: TableCell[];
  /** The width given to a column in pixels, where there is one. */
  widths: Array<number | undefined>;
  caption?: Run[];
}
export interface RuleBlock extends BlockBase {
  type: 'rule';
}

export type Block =
  | TextBlock
  | QuoteBlock
  | ListBlock
  | CodeBlock
  | FormulaBlock
  | ImageBlock
  | GalleryBlock
  | MediaBlock
  | TableBlock
  | RuleBlock;
