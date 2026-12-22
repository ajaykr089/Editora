import type { Report } from './report.js';
import { child, children, find, findAll, textContent, type XElement } from './xml.js';

/** Text for the left, centre and right of a header or footer. */
export interface PageCorners {
  left?: string;
  center?: string;
  right?: string;
}

/** The page around the text, in the form `writeDocx` (and `writePdf`) takes it: `writeDocx(doc, { ...layout })`. */
export interface PageLayout {
  /** Points (1/72 inch). */
  page: { width: number; height: number };
  margin: { top: number; right: number; bottom: number; left: number };
  /** Plain text; `{page}` and `{pages}` stand for the page number and the page count. */
  header?: PageCorners;
  footer?: PageCorners;
}

type Corner = keyof PageCorners;
type Line = Record<Corner, string>;

export interface LayoutSource {
  body: XElement | undefined;
  settings: XElement | undefined;
  /** A header or footer by its relationship id. */
  part: (id: string) => XElement | undefined;
  /** A setting of a paragraph's style, own or inherited. */
  styled: (pPr: XElement | undefined, name: string) => XElement | undefined;
  report: Report;
}

const isElement = (node: XElement | string): node is XElement => typeof node !== 'string';
const on = (element: XElement | undefined) => !!element && !['0', 'false', 'off'].includes(element.attrs['w:val'] ?? '1');

/** Sections in order. Old settings kept as a tracked change are not one. */
function sections(node: XElement | undefined, out: XElement[] = []): XElement[] {
  for (const one of node?.children ?? []) {
    if (!isElement(one) || one.name === 'w:sectPrChange' || one.name === 'w:r') continue;
    if (one.name === 'w:sectPr') out.push(one);
    else sections(one, out);
  }
  return out;
}

export function readLayout(source: LayoutSource): PageLayout {
  const all = sections(source.body);
  const points = (value: string | undefined, fallback: number) => {
    const twips = Math.abs(parseFloat(value ?? ''));
    return Number.isFinite(twips) ? Math.round((/[a-z]/i.test(value!) ? toTwips(value!) : twips) / 2) / 10 : fallback;
  };
  const size = child(all[0], 'w:pgSz')?.attrs ?? {};
  const margin = child(all[0], 'w:pgMar')?.attrs ?? {};
  const layout: PageLayout = {
    page: { width: points(size['w:w'], 612), height: points(size['w:h'], 792) },
    margin: { top: points(margin['w:top'], 72), right: points(margin['w:right'] ?? margin['w:end'], 72), bottom: points(margin['w:bottom'], 72), left: points(margin['w:left'] ?? margin['w:start'], 72) },
  };
  // Damaged or made-up numbers: what `writeDocx` would refuse becomes a plain page.
  const { page, margin: sides } = layout;
  if (![page.width, page.height].every((side) => side >= 72 && side <= 1584)) layout.page = { width: 612, height: 792 };
  if (layout.page.width - sides.left - sides.right < 36 || layout.page.height - sides.top - sides.bottom < 36) {
    const side = Math.min(72, layout.page.width / 4, layout.page.height / 4);
    layout.margin = { top: side, right: side, bottom: side, left: side };
  }

  const evenPages = on(child(source.settings, 'w:evenAndOddHeaders'));
  let others = false;
  let special = false;
  for (const kind of ['header', 'footer'] as const) {
    const read = new Map<string, PageCorners | undefined>();
    const text = (id: string | undefined) => {
      if (!id) return undefined;
      if (!read.has(id)) read.set(id, cornersOf(source.part(id), source));
      return read.get(id);
    };
    // A section without a header of its own keeps the one before it.
    const current: Record<string, PageCorners | undefined> = {};
    for (const section of all) {
      for (const reference of children(section, `w:${kind}Reference`)) current[reference.attrs['w:type'] ?? 'default'] = text(reference.attrs['r:id']);
      const same = (other: PageCorners | undefined) => !other || JSON.stringify(other) === JSON.stringify(layout[kind]);
      if (!layout[kind] && current.default) layout[kind] = current.default;
      else if (!same(current.default)) others = true;
      if ((on(child(section, 'w:titlePg')) && !same(current.first)) || (evenPages && !same(current.even))) special = true;
    }
  }
  if (special) source.report.warn('A different header or footer on the first page or on even pages was left out');
  if (others) source.report.warn('Only the first header and footer were kept; later sections have their own');
  return layout;
}

/** "2.5cm": strict files may give a unit. */
function toTwips(value: string): number {
  const unit = /[a-z]+$/i.exec(value.trim())?.[0].toLowerCase() ?? '';
  return Math.abs(parseFloat(value)) * ({ in: 1440, cm: 567, mm: 56.7, pt: 20, pc: 240, pi: 240 }[unit] ?? 1);
}

/** A header or footer as text for its left, centre and right, line by line. */
function cornersOf(root: XElement | undefined, source: LayoutSource): PageCorners | undefined {
  if (!root) return undefined;
  const lines: Line[] = [];
  blocks(root, source, lines);
  while (lines.length && !Object.values(lines[0]).some(Boolean)) lines.shift();
  while (lines.length && !Object.values(lines[lines.length - 1]).some(Boolean)) lines.pop();
  const out: PageCorners = {};
  for (const corner of ['left', 'center', 'right'] as const) {
    const text = lines.map((line) => line[corner]).join('\n');
    if (text.trim()) out[corner] = text.replace(/\n+$/, '');
  }
  return Object.keys(out).length ? out : undefined;
}

function blocks(parent: XElement, source: LayoutSource, lines: Line[]): void {
  for (const node of parent.children) {
    if (!isElement(node)) continue;
    if (node.name === 'w:p') lines.push(...paragraphLines(node, source));
    else if (node.name === 'w:tbl') {
      for (const row of findAll(node, 'w:tr')) {
        const cells = children(row, 'w:tc');
        const line: Line = { left: '', center: '', right: '' };
        cells.forEach((cell, index) => {
          const inner: Line[] = [];
          blocks(cell, source, inner);
          const text = inner.map((one) => [one.left, one.center, one.right].filter(Boolean).join(' ')).filter(Boolean).join(' ');
          // Two cells are the two sides, three are the three corners.
          const corner: Corner = cells.length === 1 ? (['left', 'center', 'right'] as const).find((name) => inner.some((one) => one[name])) ?? 'left' : index === 0 ? 'left' : index === cells.length - 1 ? 'right' : 'center';
          if (text) line[corner] = [line[corner], text].filter(Boolean).join(' ');
        });
        lines.push(line);
      }
    } else if (node.name === 'mc:AlternateContent') blocks(child(node, 'mc:Fallback') ?? child(node, 'mc:Choice') ?? { name: '', attrs: {}, children: [] }, source, lines);
    else if (/^w:(sdt|sdtContent|customXml|ins|moveTo)$/.test(node.name)) blocks(node, source, lines);
  }
}

type Stop = { position: number; corner: Corner | undefined };

function paragraphLines(p: XElement, source: LayoutSource): Line[] {
  const pPr = child(p, 'w:pPr');
  const cornerOf = (value: string | undefined): Corner | undefined => (value === 'center' ? 'center' : value === 'right' || value === 'end' ? 'right' : undefined);
  const stops: Stop[] = [];
  for (const tabs of [source.styled(pPr, 'w:tabs'), child(pPr, 'w:tabs')]) {
    for (const tab of children(tabs, 'w:tab')) {
      const position = Number(tab.attrs['w:pos']);
      const at = stops.findIndex((stop) => stop.position === position);
      if (at >= 0) stops.splice(at, 1);
      if (tab.attrs['w:val'] !== 'clear') stops.push({ position, corner: cornerOf(tab.attrs['w:val']) });
    }
  }
  stops.sort((a, b) => a.position - b.position);
  // The Header and Footer styles every Word file has: a stop in the centre and one on the right.
  if (!stops.length) stops.push({ position: 1, corner: 'center' }, { position: 2, corner: 'right' });

  let corner: Corner = cornerOf((child(pPr, 'w:jc') ?? source.styled(pPr, 'w:jc'))?.attrs['w:val']) ?? 'left';
  let tab = 0;
  const lines: Line[] = [{ left: '', center: '', right: '' }];
  const more: Line[] = [];
  const field = { depth: 0, instr: '', result: true };
  const write = (text: string) => {
    lines[lines.length - 1][corner] += text;
  };
  const page = (instr: string): string | undefined => (/^\s*PAGE\b/i.test(instr) ? '{page}' : /^\s*(NUMPAGES|SECTIONPAGES)\b/i.test(instr) ? '{pages}' : undefined);
  const visit = (node: XElement): void => {
    for (const one of node.children) {
      if (!isElement(one)) continue;
      switch (one.name) {
        case 'w:pPr':
        case 'w:rPr':
        case 'w:del':
        case 'w:moveFrom':
          break;
        case 'w:t':
          if (field.result) write(textContent(one));
          break;
        case 'w:tab':
          corner = stops[tab]?.corner ?? corner;
          tab += 1;
          if (!stops[tab - 1]?.corner) write(' ');
          break;
        case 'w:ptab':
          corner = cornerOf(one.attrs['w:alignment']) ?? 'left';
          break;
        case 'w:br':
        case 'w:cr':
          lines.push({ left: '', center: '', right: '' });
          tab = 0;
          break;
        case 'w:fldSimple': {
          const number = page(one.attrs['w:instr'] ?? '');
          if (number) write(number);
          else visit(one);
          break;
        }
        case 'w:instrText':
          if (field.depth === 1) field.instr += textContent(one);
          break;
        case 'w:fldChar': {
          const type = one.attrs['w:fldCharType'];
          if (type === 'begin') {
            field.depth += 1;
            if (field.depth === 1) Object.assign(field, { instr: '', result: false });
          } else if (field.depth === 1) {
            const number = page(field.instr);
            if (type === 'end') {
              if (number) write(number);
              Object.assign(field, { depth: 0, result: true });
            } else if (type === 'separate') field.result = !number;
          } else if (type === 'end') field.depth = Math.max(0, field.depth - 1);
          break;
        }
        case 'w:drawing':
        case 'w:pict':
        case 'w:object': {
          const boxes = findAll(one, 'w:txbxContent');
          for (const box of boxes) blocks(box, source, more);
          if (find(one, 'v:textpath')) source.report.warn('Watermarks were left out');
          else if (find(one, 'a:blip') || find(one, 'v:imagedata')) source.report.warn('Pictures in headers and footers were left out');
          break;
        }
        case 'mc:AlternateContent':
          visit(child(one, 'mc:Fallback') ?? child(one, 'mc:Choice') ?? { name: '', attrs: {}, children: [] });
          break;
        default:
          visit(one);
      }
    }
  };
  visit(p);
  for (const line of lines) for (const name of ['left', 'center', 'right'] as const) line[name] = line[name].replace(/\s+/g, ' ').trim();
  return [...lines, ...more];
}
