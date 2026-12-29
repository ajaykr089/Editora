import { Engine, type Look } from './engine';
import { bounds, CARD, grow, labelOf, labelPlacement, pathOf, untilTip, type Point, type Rect, type Size } from './geometry';
import { PATHS } from './icons';
import { fill, LABELS, type WorkflowLabels } from './labels';
import { HEAD, rulesOf } from './model';
import { lookOf, type WorkflowRunStatus } from './run';
import { statusColor, themeOf, type WorkflowThemeProp } from './theme';
import type { WorkflowGraph, WorkflowIcon, WorkflowRun, WorkflowStepType } from './types';

export interface WorkflowPictureOptions {
  stepTypes?: readonly WorkflowStepType[];
  /** Shows how a run went. */
  run?: WorkflowRun | null;
  waiting?: readonly string[];
  /** Round lines. */
  curves?: boolean;
  /** Only these steps, with the lines between them. */
  steps?: readonly string[];
  theme?: WorkflowThemeProp;
  labels?: Partial<WorkflowLabels>;
  /** What is in the cards goes from right to left. */
  isRTL?: boolean;
  nodeSize?: Size;
  errorHandling?: boolean;
  /** Empty space around it. Default 24. */
  padding?: number;
  /** A color, or `null` for none. Default that of the theme's canvas. */
  background?: string | null;
}

const escaped = (text: string): string =>
  // Characters XML does not allow would make all of it unreadable.
  // eslint-disable-next-line no-control-regex
  text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"']/g, (one) => `&#${one.charCodeAt(0)};`);
const tag = (name: string, attributes: Record<string, string | number | null | undefined>, inside = ''): string => {
  const all = Object.entries(attributes).flatMap(([key, value]) => (value === null || value === undefined ? [] : [` ${key}="${typeof value === 'number' ? Math.round(value * 100) / 100 : escaped(value)}"`]));
  return inside ? `<${name}${all.join('')}>${inside}</${name}>` : `<${name}${all.join('')}/>`;
};

/** How wide a text is, about: there is nothing here to measure it with. A little too wide is better than cut off. */
const widthOf = (text: string, size: number): number => {
  let width = 0;
  for (const one of text) width += /[iIjl.,:;|!'`()[\] ]/.test(one) ? 0.32 : /[mwMW@%]/.test(one) ? 0.9 : one.codePointAt(0)! > 0x2e7f ? 1.05 : /[A-Z]/.test(one) ? 0.7 : 0.58;
  return width * size;
};
const short = (text: string, room: number, size: number): string => {
  if (widthOf(text, size) <= room) return text;
  const all = Array.from(text);
  while (all.length && widthOf(`${all.join('')}…`, size) > room) all.pop();
  return `${all.join('').trimEnd()}…`;
};
/** A text in lines, broken between words where it can be. */
const wrapped = (text: string, room: number, size: number, most: number): string[] => {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const longer = line ? `${line} ${word}` : word;
      if (!line || widthOf(longer, size) <= room) line = longer;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines.length > most ? [...lines.slice(0, most - 1), `${lines[most - 1]}…`].map((line) => short(line, room, size)) : lines.map((line) => short(line, room, size));
};

/** Icons can come with a workflow from anywhere: only shapes, and nothing that runs or loads something. */
const isPlain = (inner: string): boolean => {
  const rest = inner.replace(/<(path|circle|ellipse|rect|line|polyline|polygon|g)((?:\s+[a-z][a-z-]*="[^"<>&]*")*)\s*\/?>|<\/(?:path|circle|ellipse|rect|line|polyline|polygon|g)>/gi, (_, _name, attributes: string = '') => (/\s(on[a-z]+|href|style|id|class)=|url\(/i.test(attributes) ? '<' : ''));
  return !/[<>&]/.test(rest);
};

/** A workflow as the text of an SVG file: for a print, a mail or a document. Needs no screen, so it works on a server too. */
export function workflowToSvg(graph: WorkflowGraph, { stepTypes, run = null, waiting, curves = false, steps, theme: look = 'light', labels, isRTL = false, nodeSize = CARD, errorHandling = false, padding = 24, background }: WorkflowPictureOptions = {}): string {
  const theme = themeOf(look, null);
  const words = { ...LABELS, ...labels };
  const only = steps && new Set(steps);
  const part: WorkflowGraph = only ? { nodes: graph.nodes.filter(({ id }) => only.has(id)), edges: graph.edges.filter(({ from, to }) => only.has(from) && only.has(to)), notes: graph.notes?.filter((note) => Array.isArray(note.steps) && note.steps.some((id) => only.has(id))) } : graph;
  // It knows where all is, and what it looks like.
  const engine = new Engine(
    { graph: part, selection: null, isSelecting: false, readOnly: true, minZoom: 0.1, maxZoom: 2, rules: rulesOf({ stepTypes, labels: words, size: nodeSize, errorHandling }), run, waiting, isCurved: curves },
    { set() {}, glide() {}, stop() {} },
    { now: () => 0, after: () => () => {}, frame: () => () => {} },
  );
  const parts: string[] = [];
  const places: Rect[] = [engine.content];
  const font = { 'font-family': 'system-ui, -apple-system, Roboto, Helvetica, Arial, sans-serif' };
  /** `x` is from the side where lines start. */
  const text = (inside: string, rect: Rect, x: number, y: number, size: number, color: string, weight = 400) =>
    inside ? tag('text', { x: isRTL ? rect.x + rect.width - x : rect.x + x, y: rect.y + y, 'font-size': size, 'font-weight': weight, fill: color, ...(isRTL && { 'text-anchor': 'end' }) }, escaped(inside)) : '';
  const box = ({ x, y, width, height }: Rect, radius: number, more: Record<string, string | number | undefined>) => tag('rect', { x, y, width, height, rx: Math.min(radius, height / 2), ...more });
  const shown = { x: 0, width: 0 };
  const from = (rect: Rect, x: number, width: number) => (isRTL ? rect.x + rect.width - x - width : rect.x + x);
  const sign = (status: WorkflowRunStatus, x: number, y: number) => {
    const color = statusColor(status, theme);
    const isHollow = status === 'pending' || status === 'skipped';
    const stroke = { fill: 'none', stroke: isHollow ? color : theme.onAccent, 'stroke-width': 2.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
    const drawn = { success: 'M8 14.5l4 4 8-8.5', error: 'M9 9l10 10M19 9l-10 10', skipped: 'M9 14h10', waiting: 'M11 9v10M17 9v10', running: 'M10 14h.01M14 14h.01M18 14h.01', warning: 'M14 7.500v8M14 20h.01', pending: '' }[status];
    return tag('g', { transform: `translate(${x} ${y})` }, tag('circle', { cx: 14, cy: 14, r: isHollow ? 13 : 14, fill: isHollow ? 'none' : color, stroke: isHollow ? color : undefined, 'stroke-width': isHollow ? 2 : undefined, 'stroke-dasharray': status === 'pending' ? '5 4' : undefined }) + (drawn ? tag('path', { d: drawn, ...stroke }) : ''));
  };
  const picture = (icon: WorkflowIcon | null, title: string, x: number, y: number, color: string) => {
    const inner = icon && (typeof icon === 'object' ? (isPlain(icon.svg) ? icon.svg : null) : PATHS[icon]);
    const tile = tag('rect', { x, y, width: 36, height: 36, rx: 9, fill: color });
    if (inner) return tile + `<g transform="translate(${x + 9} ${y + 9}) scale(0.75)" fill="none" stroke="${escaped(theme.onAccent)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner.replace(/currentColor/g, escaped(theme.onAccent))}</g>`;
    return tile + tag('text', { x: x + 18, y: y + 24, 'font-size': 16, 'font-weight': 700, 'text-anchor': 'middle', fill: theme.onAccent }, escaped((Array.from(title.trim())[0] ?? '').toUpperCase()));
  };

  const titles: string[] = [];
  const notes = part.notes ?? [];
  const groups = notes.flatMap(({ id }) => engine.groupState(id) ?? []);
  for (const { note, isFolded, ...rect } of groups) {
    if (isFolded) continue;
    const tone = theme.tones[note.tone ?? 'gray'] ?? theme.tones.gray;
    parts.push(box(rect, 16, { fill: tone, 'fill-opacity': 0.1, stroke: tone }));
    // Above the lines, which would go through the words.
    const title = short(note.text || words.group, rect.width - 24, 13);
    const width = Math.min(rect.width - 14, widthOf(title, 13) + 14);
    titles.push(box({ x: from(rect, 7, width), y: rect.y + 8, width, height: 20 }, 7, { fill: background ?? theme.canvas }), text(title, rect, 13, HEAD / 2 + 5, 13, theme.text, 700));
  }
  for (const { id } of notes) {
    if (engine.groups.has(id)) continue;
    const { note, ...rect } = engine.noteState(id)!;
    parts.push(box(rect, 8, { fill: theme.note, stroke: theme.border }));
    wrapped(note.text, rect.width - 20, 13, Math.max(1, Math.floor((rect.height - 20) / 18))).forEach((line, at) => parts.push(text(line, rect, 10, 23 + at * 18, 13, theme.noteText)));
  }
  const texts: string[] = [];
  const lines = part.edges.flatMap(({ id }) => engine.lineState(id) ?? []);
  // The way a run took lies on top.
  for (const { edge, route, curve, isTaken } of [...lines].sort((a, b) => Number(!!a.isTaken) - Number(!!b.isTaken))) {
    const color = isTaken ? theme.success : isTaken === null && edge.tone === 'success' ? theme.success : isTaken === null && edge.tone === 'danger' ? theme.danger : theme.line;
    places.push(bounds(route));
    const d = curve ? pathOf({ ...curve, to: untilTip([curve.into, curve.to])[1] }) : untilTip(route).map(({ x, y }, at) => `${at ? 'L' : 'M'}${x} ${y}`).join('');
    parts.push(tag('path', { d, fill: 'none', stroke: color, 'stroke-width': isTaken ? 3 : 2, 'stroke-linejoin': 'round', 'stroke-dasharray': edge.dashed || isTaken === false ? '6 4' : undefined }));
    const [end, before] = [route[route.length - 1], route[route.length - 2]];
    const isLevel = Math.abs(end.x - before.x) > Math.abs(end.y - before.y);
    const way = isLevel ? Math.sign(end.x - before.x) : Math.sign(end.y - before.y) || 1;
    const corner = (side: number): Point => (isLevel ? { x: end.x - way * 8, y: end.y + side * 5 } : { x: end.x + side * 5, y: end.y - way * 8 });
    parts.push(tag('polygon', { points: [end, corner(1), corner(-1)].map(({ x, y }) => `${x},${y}`).join(' '), fill: color }));
    if (!edge.label) continue;
    const name = short(edge.label, 152, 12);
    const { x, y, align } = curve ? labelOf(route) : labelPlacement(route, !!edge.onError);
    const width = widthOf(name, 12) + 8;
    const rect = { x: align === 'center' ? x - width / 2 : x, y: align === 'center' || curve ? y : y + 12, width, height: 16 };
    places.push(rect);
    texts.push(box(rect, 4, { fill: background ?? theme.canvas }), tag('text', { x: rect.x + width / 2, y: rect.y + 12, 'font-size': 12, 'font-weight': 600, 'text-anchor': 'middle', fill: isTaken || (isTaken === null && edge.tone && edge.tone !== 'neutral') ? color : theme.muted }, escaped(name)));
  }
  parts.push(...texts, ...titles);
  const card = (rect: Rect, title: string, second: string, sideOf: (x: number) => string, stroke: string, { radius = 12, isDashed = false, color = theme.text, secondColor = theme.muted, wide = 36, inset = 12 } = {}) => {
    shown.x = inset + wide + 10;
    shown.width = rect.width - shown.x - inset;
    const middle = rect.height / 2;
    parts.push(
      box(rect, radius, { fill: theme.card, stroke, 'stroke-dasharray': isDashed ? '5 4' : undefined }),
      sideOf(from(rect, inset, wide)),
      text(short(title, shown.width, 14), rect, shown.x, second ? middle - 3 : middle + 5, 14, color, 600),
      text(short(second, shown.width, 12), rect, shown.x, middle + 14, 12, secondColor),
    );
  };
  for (const node of part.nodes) {
    const { look: { title, description, tone, icon, kind, isDisabled, run: went }, ...rect } = engine.state(node.id)! as { look: Look } & Rect;
    if (engine.viewOf(node.id) !== node.id) continue;
    const isOut = went?.status === 'skipped' || went?.status === 'pending';
    const mark = went && !isOut && went.status !== 'success' ? statusColor(went.status, theme) : null;
    const top = rect.y + rect.height / 2;
    card(rect, title, description, (x) => (went ? sign(went.status, x, top - 14) : tag('g', { opacity: isDisabled ? 0.45 : undefined }, picture(icon, title, x, top - 18, theme.tones[isDisabled ? 'gray' : tone] ?? theme.tones.gray))), mark ?? theme.border, {
      radius: kind === 'condition' ? 999 : 12, isDashed: kind === 'condition', inset: kind === 'condition' ? 16 : 12, wide: went ? 28 : 36, color: isDisabled || isOut ? theme.muted : theme.text, secondColor: mark ?? theme.muted,
    });
  }
  for (const { note, isFolded, steps: own, status, ...rect } of groups) {
    if (!isFolded) continue;
    const { x, y, width, height } = rect;
    for (const by of [2, 1]) parts.push(box({ x: x + by * 5, y, width: width - by * 10, height: height + by * 4 }, 12, { fill: theme.card, stroke: theme.border }));
    places.push(grow(rect, 8));
    const count = own.length === 1 ? words.oneStep : fill(words.someSteps, { count: own.length });
    const isWaiting = status === 'waiting';
    card(rect, note.text || words.group, status ? `${lookOf({ status: isWaiting ? 'running' : status }, isWaiting, words).label} · ${count}` : count, (at) => (status ? sign(status, at, y + height / 2 - 14) : box({ x: at + (isRTL ? 28 : 0), y: y + 12, width: 8, height: height - 24 }, 4, { fill: theme.tones[note.tone ?? 'gray'] ?? theme.tones.gray })), theme.border, { wide: status ? 28 : 8 });
  }
  const all = places.filter((one, at) => at || part.nodes.length || notes.length);
  const { x, y, width, height } = grow(bounds(all.flatMap((one) => [one, { x: one.x + one.width, y: one.y + one.height }])), Math.max(0, padding));
  const paper = background === null ? '' : tag('rect', { x, y, width, height, fill: background ?? theme.canvas });
  return tag('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [x, y, width, height].map((one) => Math.round(one * 100) / 100).join(' '), width, height, ...font }, paper + parts.join('') || ' ');
}
