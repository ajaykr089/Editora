import type { WorkflowIcon, WorkflowIconName } from './types';

/** Inner markup of 24x24 stroke icons (round caps and joins, drawn in currentColor). */
const PATHS: Record<WorkflowIconName | UiIconName, string> = {
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  sparkles: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  accessibility: '<circle cx="12" cy="4.5" r="1.5"/><path d="M5 8h14M12 8v6M9 21l3-7 3 7"/>',
  pen: '<path d="m15 4 5 5L9 20H4v-5z"/>',
  branch: '<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 8v8M18 10a6 6 0 0 1-6 6H8"/>',
  approval: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 11l2 2 4-4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  file: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  code: '<path d="m8 8-5 4 5 4M16 8l5 4-5 4M14 4l-4 16"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  // Interface icons (not offered for steps, but drawn the same way).
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  play: '<path d="M7 4v16l13-8z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  cursor: '<path d="m4 4 7 17 2-7 7-2z"/>',
  note: '<path d="M4 4h16v10l-6 6H4z"/><path d="M14 20v-6h6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  rerun: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  statusSuccess: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  statusWarning: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.5"/>',
  statusError: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
  statusSkipped: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  statusRunning: '<path d="M12 3a9 9 0 1 0 9 9"/>',
  statusPending: '<circle cx="12" cy="12" r="9"/>',
};

export type UiIconName =
  | 'search'
  | 'copy'
  | 'trash'
  | 'play'
  | 'plus'
  | 'minus'
  | 'fit'
  | 'cursor'
  | 'note'
  | 'grid'
  | 'close'
  | 'chevron'
  | 'more'
  | 'rerun'
  | 'statusSuccess'
  | 'statusWarning'
  | 'statusError'
  | 'statusSkipped'
  | 'statusRunning'
  | 'statusPending';

export const WORKFLOW_ICON_NAMES = Object.keys(PATHS).filter(
  (name) => !name.startsWith('status') && !['search', 'play', 'plus', 'minus', 'fit', 'cursor', 'note', 'grid', 'close', 'chevron', 'more', 'rerun'].includes(name),
) as WorkflowIconName[];

const SVG_NS = 'http://www.w3.org/2000/svg';

/** An icon element: `aria-hidden` unless it is given a label. */
export function icon(name: WorkflowIcon | UiIconName | undefined, size = 16, label?: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'ewf-i');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }
  const markup = typeof name === 'object' && name ? name.svg : PATHS[(name as WorkflowIconName) || 'bolt'] ?? PATHS.bolt;
  svg.innerHTML = markup;
  if (typeof name === 'object') cleanShapes(svg);
  return svg;
}

const SHAPES = new Set(['path', 'circle', 'rect', 'ellipse', 'line', 'polyline', 'polygon', 'g']);

/** Keeps only plain shapes in a custom icon: no scripts, handlers, links or foreign content. */
function cleanShapes(root: Element): void {
  for (const el of Array.from(root.querySelectorAll('*'))) {
    if (!SHAPES.has(el.localName)) {
      el.remove();
      continue;
    }
    for (const attr of Array.from(el.attributes)) {
      const n = attr.name.toLowerCase();
      if (n.startsWith('on') || n.includes('href') || n === 'style') el.removeAttribute(attr.name);
    }
  }
}
