import { createStyleElement } from '../../shared/injectedStyles';

/**
 * Underlines wrong words without touching the document: nothing is added to the HTML, so nothing can be saved with it,
 * undone, or sent to other people editing. The CSS Custom Highlight API draws them; browsers without it (Firefox before
 * 140) get lines in a layer over the text.
 */

const STYLE_ID = 'rte-spelling-styles';
const ALL = 'editora-spelling';
const CURRENT = 'editora-spelling-current';
const MAX_DRAWN = 300;

const WAVE = (color: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='6' height='4'><path d='M0 3 Q1.5 0 3 2 T6 3' fill='none' stroke='${color}'/></svg>`)}")`;

const CSS_TEXT = `
  ::highlight(${ALL}) { text-decoration: underline wavy #d92d20; }
  ::highlight(${CURRENT}) { text-decoration: underline wavy #d92d20; background-color: rgba(217, 45, 32, 0.16); }
  .rte-spelling-layer { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 1; }
  .rte-spelling-layer i { position: absolute; background: ${WAVE('#d92d20')} left bottom / 6px 4px repeat-x; }
  .rte-spelling-layer i[data-current] { background-color: rgba(217, 45, 32, 0.16); }
`;

interface HighlightLike {
  add(range: Range): unknown;
  delete(range: Range): unknown;
  priority: number;
}

let shared: { all: HighlightLike; current: HighlightLike } | null = null;

function highlights(): { all: HighlightLike; current: HighlightLike } | null {
  const registry = (globalThis.CSS as unknown as { highlights?: Map<string, unknown> } | undefined)?.highlights;
  const HighlightClass = (globalThis as unknown as { Highlight?: new () => HighlightLike }).Highlight;
  if (!registry || !HighlightClass) return null;
  if (!shared) {
    shared = { all: new HighlightClass(), current: new HighlightClass() };
    shared.current.priority = 1;
  }
  registry.set(ALL, shared.all);
  registry.set(CURRENT, shared.current);
  return shared;
}

export class Underlines {
  private ranges: Range[] = [];
  private current: Range[] = [];
  private layer: HTMLElement | null = null;

  constructor(
    private readonly content: HTMLElement,
    private readonly root: HTMLElement,
  ) {
    if (!document.getElementById(STYLE_ID)) {
      const style = createStyleElement();
      style.id = STYLE_ID;
      style.textContent = CSS_TEXT;
      document.head.appendChild(style);
    }
  }

  show(ranges: Range[], current: Range[]): void {
    const painted = highlights();
    if (painted) {
      this.ranges.forEach((range) => painted.all.delete(range));
      this.current.forEach((range) => painted.current.delete(range));
      ranges.forEach((range) => painted.all.add(range));
      current.forEach((range) => painted.current.add(range));
    }
    this.ranges = ranges;
    this.current = current;
    if (!painted) this.place();
  }

  /** Moves the drawn lines to where the words are now. Highlights move by themselves. */
  readonly place = (): void => {
    if (highlights() || (this.ranges.length === 0 && !this.layer)) return;
    if (!this.layer) {
      this.layer = document.createElement('div');
      this.layer.className = 'rte-spelling-layer';
      this.layer.setAttribute('aria-hidden', 'true');
      this.root.appendChild(this.layer);
    }
    const origin = this.layer.getBoundingClientRect();
    const text = this.content.getBoundingClientRect();
    const lines: HTMLElement[] = [];
    for (const range of this.ranges) {
      if (lines.length >= MAX_DRAWN) break;
      for (const box of Array.from(range.getClientRects?.() ?? [])) {
        if (box.bottom < Math.max(0, text.top) || box.top > Math.min(window.innerHeight, text.bottom)) continue;
        const line = document.createElement('i');
        line.toggleAttribute('data-current', this.current.includes(range));
        Object.assign(line.style, {
          left: `${box.left - origin.left}px`,
          top: `${box.top - origin.top}px`,
          width: `${box.width}px`,
          height: `${box.height + 1}px`,
        });
        lines.push(line);
      }
    }
    this.layer.replaceChildren(...lines);
  };

  destroy(): void {
    this.show([], []);
    this.layer?.remove();
    this.layer = null;
  }
}
