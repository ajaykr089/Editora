/**
 * The logical structure of the document (headings, paragraphs, lists,
 * links...), recorded while drawing so that every piece of page content knows
 * which element it belongs to. Content is wrapped in marked-content sequences
 * with an MCID from the first version, so the PDF/UA structure tree can be
 * written from this without changing how pages are drawn.
 */

export type StructType =
  | 'Document' | 'P' | 'H1' | 'H2' | 'H3' | 'H4' | 'H5' | 'H6' | 'BlockQuote' | 'Code'
  | 'L' | 'LI' | 'Lbl' | 'LBody' | 'Link' | 'Span' | 'Figure' | 'Table' | 'TR' | 'TH' | 'TD'
  | 'TOC' | 'TOCI' | 'Note' | 'Formula';

/** Content on a page: the MCID of a marked-content sequence. */
export interface MarkedContent {
  page: number;
  mcid: number;
}

export interface StructProps {
  /** Replacement text (alt text of figures). */
  alt?: string;
  /** What a screen reader should read instead of the content (bullets, checkboxes). */
  actualText?: string;
  /** Link target, for Link elements. */
  href?: string;
  /** Table cells: what a header cell heads, and how many rows and columns a cell spans. */
  scope?: 'Row' | 'Column';
  rowspan?: number;
  colspan?: number;
  /** Lists: how items are numbered or marked. */
  listNumbering?: 'Disc' | 'Circle' | 'Square' | 'Decimal' | 'LowerAlpha' | 'UpperAlpha' | 'LowerRoman' | 'UpperRoman' | 'None';
  /** A name for the element that no other has (PDF/UA asks for one on notes). */
  id?: string;
}

export class StructElem {
  readonly kids: Array<StructElem | MarkedContent> = [];
  private attached: boolean;

  constructor(readonly type: StructType, readonly parent: StructElem | null, readonly props: StructProps = {}) {
    this.attached = parent === null;
  }

  child(type: StructType, props?: StructProps): StructElem {
    return new StructElem(type, this, props);
  }

  /**
   * Record content of this element. Elements join their parent when their
   * first content is drawn, so the tree is in reading order and elements with
   * nothing on any page (an empty paragraph) are left out.
   */
  addContent(content: MarkedContent): void {
    this.attach();
    this.kids.push(content);
  }

  /** Join the parent even without content of its own (empty table cells still belong to their table). */
  ensureAttached(): void {
    this.attach();
  }

  private attach(): void {
    if (this.attached) return;
    this.parent!.attach();
    this.parent!.kids.push(this);
    this.attached = true;
  }
}
