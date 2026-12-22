import type { Block, TableCellNode } from './ast.js';
import { child, children, escapeXml, find, findAll, textContent, type XElement } from './xml.js';

/**
 * Charts. Word keeps the numbers a chart shows inside the file, but no picture of it, so the picture is drawn here:
 * an SVG that looks like Word's own default styles. Unusual kinds (surface charts) are given as a table instead.
 */

type Kind = 'bar' | 'column' | 'line' | 'area' | 'pie' | 'doughnut' | 'scatter' | 'bubble' | 'radar' | 'stock';

interface Series {
  name: string;
  categories: string[];
  /** Horizontal positions, for scatter and bubble charts. */
  x: Array<number | undefined>;
  values: Array<number | undefined>;
  format: string;
  color: string;
  /** Colours of single points (pie slices). */
  points: Map<number, string>;
  labels: 'value' | 'percent' | undefined;
}

interface Group {
  kind: Kind;
  grouping: 'clustered' | 'stacked' | 'percent';
  series: Series[];
  secondary: boolean;
  /** Lines: joined up, or only markers. */
  lines: boolean;
}

interface Axis {
  title: string;
  min?: number;
  max?: number;
  hidden: boolean;
  format: string;
}

export interface Chart {
  title: string;
  groups: Group[];
  legend: boolean;
  category: Axis;
  value: Axis;
  second: Axis;
  known: boolean;
}

const COLORS = ['#4472c4', '#ed7d31', '#a5a5a5', '#ffc000', '#5b9bd5', '#70ad47'];
const KINDS: Record<string, Kind> = { bar: 'column', line: 'line', area: 'area', pie: 'pie', ofPie: 'pie', doughnut: 'doughnut', scatter: 'scatter', bubble: 'bubble', radar: 'radar', stock: 'stock' };
const NAMES: Record<Kind, string> = { bar: 'Bar chart', column: 'Column chart', line: 'Line chart', area: 'Area chart', pie: 'Pie chart', doughnut: 'Doughnut chart', scatter: 'Scatter chart', bubble: 'Bubble chart', radar: 'Radar chart', stock: 'Stock chart' };

const value = (parent: XElement | undefined, name: string) => child(parent, name)?.attrs.val;
const isOn = (parent: XElement | undefined, name: string, fallback = false) => {
  const element = child(parent, name);
  return element ? !['0', 'false'].includes(element.attrs.val ?? '1') : fallback;
};

/** Accent colours of the document's theme. */
export function themeColors(theme: XElement | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const one of children(find(theme, 'a:clrScheme'))) {
    const color = child(one, 'a:srgbClr')?.attrs.val ?? child(one, 'a:sysClr')?.attrs.lastClr;
    if (color && /^[0-9a-f]{6}$/i.test(color)) out.set(one.name.slice(2), `#${color.toLowerCase()}`);
  }
  for (const [alias, name] of [['tx1', 'dk1'], ['bg1', 'lt1'], ['tx2', 'dk2'], ['bg2', 'lt2']]) if (out.has(name)) out.set(alias, out.get(name)!);
  return out;
}

function fillOf(spPr: XElement | undefined, line: boolean, theme: Map<string, string>): string | undefined {
  const fill = child(line ? child(spPr, 'a:ln') : spPr, 'a:solidFill');
  const rgb = child(fill, 'a:srgbClr')?.attrs.val;
  if (rgb && /^[0-9a-f]{6}$/i.test(rgb)) return `#${rgb.toLowerCase()}`;
  return theme.get(child(fill, 'a:schemeClr')?.attrs.val ?? '');
}

/** The cached points of a reference, by position; gaps stay empty. */
function cached(parent: XElement | undefined): { values: string[]; format: string } {
  // Categories on several levels: the first level is the one next to the axis.
  const cache = find(parent, 'c:lvl') ?? find(parent, 'c:strCache') ?? find(parent, 'c:numCache') ?? find(parent, 'c:strLit') ?? find(parent, 'c:numLit');
  const values: string[] = [];
  for (const point of children(cache, 'c:pt')) {
    const index = Number(point.attrs.idx);
    if (index >= 0 && index < 10000) values[index] = textContent(child(point, 'c:v') ?? point);
  }
  const count = Math.min(10000, Number(value(cache ?? parent, 'c:ptCount') ?? value(find(parent, 'c:multiLvlStrCache'), 'c:ptCount') ?? values.length) || 0);
  return { values: Array.from({ length: Math.max(count, values.length) }, (_, index) => values[index] ?? ''), format: textContent(child(cache, 'c:formatCode') ?? { name: '', attrs: {}, children: [] }) };
}

// Beyond this, adding and scaling would overflow; no real chart goes there.
const usable = (text: string | undefined) => !!text?.trim() && Math.abs(Number(text)) < 1e100;
const numbers = (values: string[]) => values.map((text) => (usable(text) ? Number(text) : undefined));
const titleText = (title: XElement | undefined) => (title ? findAll(title, 'a:p').map((p) => findAll(p, 'a:t').map(textContent).join('')).join(' ').trim() || cached(title).values.join(' ').trim() : '');

const isDate = (format: string) => /[ymd]/i.test(format.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')) && !/general/i.test(format);

export function readChart(root: XElement, theme: Map<string, string>): Chart {
  const chart = find(root, 'c:chart');
  const plot = child(chart, 'c:plotArea');
  const palette = COLORS.map((color, index) => theme.get(`accent${index + 1}`) ?? color);
  const epoch = isOn(find(root, 'c:chartSpace') ?? child(root, 'c:chartSpace'), 'c:date1904') ? 24107 : 25569;
  const axes = new Map<string, XElement>();
  for (const axis of children(plot)) if (/^c:(cat|val|date|ser)Ax$/.test(axis.name)) axes.set(value(axis, 'c:axId') ?? '', axis);
  const groups: Group[] = [];
  let known = true;
  let first: { x?: XElement; y?: XElement } | undefined;
  let second: XElement | undefined;
  for (const element of children(plot)) {
    const name = /^c:(\w+?)(3D)?Chart$/.exec(element.name)?.[1];
    if (!name) continue;
    let kind = KINDS[name];
    if (!kind) known = false;
    kind ??= 'column';
    if (kind === 'column' && value(element, 'c:barDir') === 'bar') kind = 'bar';
    const own = children(element, 'c:axId').map((axis) => axes.get(axis.attrs.val)).filter((axis): axis is XElement => !!axis);
    const y = kind === 'scatter' || kind === 'bubble' ? own[1] : own.find((axis) => axis.name === 'c:valAx');
    const x = own.find((axis) => axis !== y);
    first ??= { x, y };
    const secondary = !!y && !!first.y && y !== first.y;
    if (secondary) second = y;
    const grouping = value(element, 'c:grouping') ?? 'clustered';
    const offset = groups.reduce((total, group) => total + group.series.length, 0);
    const vary = isOn(element, 'c:varyColors') || kind === 'pie' || kind === 'doughnut';
    const all = children(element, 'c:ser');
    const outer = child(element, 'c:dLbls');
    groups.push({
      kind,
      secondary,
      grouping: grouping === 'percentStacked' ? 'percent' : grouping === 'stacked' ? 'stacked' : 'clustered',
      lines: kind !== 'scatter' || !/^(lineMarker|marker)$/.test(value(element, 'c:scatterStyle') ?? 'marker') || all.some((one) => child(child(one, 'c:spPr'), 'a:ln') && !child(child(child(one, 'c:spPr'), 'a:ln'), 'a:noFill')),
      series: all.map((ser, index): Series => {
        const label = child(ser, 'c:dLbls') ?? outer;
        const categories = cached(child(ser, 'c:cat') ?? child(ser, 'c:xVal'));
        const values = cached(child(ser, 'c:val') ?? child(ser, 'c:yVal'));
        const dates = isDate(categories.format);
        const line = kind === 'line' || kind === 'scatter' || kind === 'radar' || kind === 'stock';
        const position = Number(value(ser, 'c:idx') ?? offset + index);
        const color = fillOf(child(ser, 'c:spPr'), line, theme) ?? (line ? fillOf(child(child(ser, 'c:marker'), 'c:spPr'), false, theme) : undefined) ?? palette[(position >= 0 ? position : 0) % 6];
        const points = new Map<number, string>();
        if (vary && all.length === 1 || kind === 'doughnut') values.values.forEach((_, at) => points.set(at, palette[at % 6]));
        for (const point of children(ser, 'c:dPt')) {
          const own = fillOf(child(point, 'c:spPr'), false, theme);
          if (own) points.set(Number(value(point, 'c:idx')), own);
        }
        return {
          name: cached(child(ser, 'c:tx')).values.join(' ') || (child(child(ser, 'c:tx'), 'c:v') ? textContent(child(child(ser, 'c:tx'), 'c:v')!) : '') || `Series ${offset + index + 1}`,
          categories: categories.values.map((text) => (text && Number.isFinite(Number(text)) ? (dates ? dateText(Number(text), epoch, categories.format) : formatNumber(Number(text), categories.format)) : text)),
          x: numbers(categories.values),
          values: numbers(values.values),
          format: values.format,
          color,
          points,
          labels: isOn(label, 'c:showPercent') ? 'percent' : isOn(label, 'c:showVal') ? 'value' : undefined,
        };
      }),
    });
  }
  const axisOf = (axis: XElement | undefined): Axis => {
    const scaling = child(axis, 'c:scaling');
    const limit = (name: string) => (usable(value(scaling, name)) ? Number(value(scaling, name)) : undefined);
    const format = child(axis, 'c:numFmt');
    return { title: titleText(child(axis, 'c:title')), min: limit('c:min'), max: limit('c:max'), hidden: isOn(axis, 'c:delete'), format: format && format.attrs.sourceLinked !== '1' ? format.attrs.formatCode ?? '' : '' };
  };
  const series = groups.flatMap((group) => group.series);
  const title = child(chart, 'c:title');
  return {
    // A title element with no text of its own shows the name of the only series.
    title: title ? titleText(title) || (series.length === 1 ? series[0].name : '') : '',
    groups,
    // Prices are drawn in one colour, so there is nothing to tell apart.
    legend: !!child(chart, 'c:legend') && !groups.every((group) => group.kind === 'stock'),
    category: axisOf(first?.x),
    value: axisOf(first?.y),
    second: axisOf(second),
    known: known && series.some((one) => one.values.some((number) => number !== undefined)),
  };
}

// ---- numbers ------------------------------------------------------------------------------

function dateText(serial: number, epoch: number, format: string): string {
  const date = new Date((serial - epoch) * 86400000);
  if (Number.isNaN(date.getTime())) return String(serial);
  const [year, month, day] = date.toISOString().slice(0, 10).split('-');
  const name = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(month) - 1];
  if (!/m/i.test(format)) return year;
  if (!/d/i.test(format)) return /y/i.test(format) ? `${name} ${year}` : name;
  return /y/i.test(format) ? `${Number(day)} ${name} ${year}` : `${Number(day)} ${name}`;
}

/** A number the way its Excel format shows it: percent, thousands, decimals and a currency sign. */
export function formatNumber(number: number, format = ''): string {
  const code = format.split(';')[0];
  const bare = code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
  if (!bare || /general|@/i.test(bare) || !/[0#]/.test(bare)) return String(Number(number.toPrecision(10)));
  const percent = bare.includes('%');
  const decimals = /\.([0#]+)/.exec(bare)?.[1] ?? '';
  let text = Math.abs(percent ? number * 100 : number).toFixed(Math.min(10, decimals.length));
  for (let optional = /#*$/.exec(decimals)![0].length; optional > 0 && /\.\d*0$/.test(text); optional -= 1) text = text.slice(0, -1);
  text = text.replace(/\.$/, '');
  if (/[#0],[#0]/.test(bare)) text = text.replace(/\d+/, (whole) => whole.replace(/\B(?=(\d{3})+$)/g, ','));
  const sign = /[$€£¥₹]/.exec(code);
  if (sign) text = sign.index < code.search(/[0#]/) ? sign[0] + text : `${text} ${sign[0]}`;
  return `${number < 0 && Number(text.replace(/[^\d.]/g, '')) ? '-' : ''}${text}${percent ? '%' : ''}`;
}

interface Scale {
  min: number;
  max: number;
  ticks: number[];
}

/** Round numbers for an axis, about `count` of them. */
function scaleOf(values: number[], axis: Axis, count: number, fromZero: boolean): Scale {
  let low = values.length ? values.reduce((a, b) => Math.min(a, b)) : 0;
  let high = values.length ? values.reduce((a, b) => Math.max(a, b)) : 1;
  // Like Word, start at zero unless the values are close together and far from it.
  if (fromZero || (low > 0 && (high - low) / high > 0.1667)) low = Math.min(0, low);
  if (high < 0 && fromZero) high = 0;
  if (axis.min !== undefined) low = axis.min;
  if (axis.max !== undefined) high = axis.max;
  if (!(high > low)) high = low + (Math.abs(low) || 1);
  const raw = (high - low) / Math.max(2, count);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((factor) => factor * power).find((candidate) => candidate >= raw * 0.999) ?? raw;
  const min = axis.min ?? Math.floor(low / step + 1e-9) * step;
  let max = axis.max ?? Math.ceil(high / step - 1e-9) * step;
  // A bar that ends exactly at the top gets some air.
  if (axis.max === undefined && max === high && fromZero && high > 0) max += step;
  const ticks: number[] = [];
  for (let tick = min; tick <= max + step * 1e-6 && ticks.length < 50; tick += step) ticks.push(Number(tick.toPrecision(12)));
  return { min, max, ticks };
}

// ---- drawing ------------------------------------------------------------------------------

const round = (number: number) => Math.round(number * 10) / 10;
const FONT = 12;
/** Close enough to lay labels out without a font at hand. */
const widthOf = (text: string, size = FONT) => Array.from(text).reduce((total, char) => total + (/[\u1100-\uffdc]/.test(char) ? 1 : /[iljtfI1.,:;'|!() ]/.test(char) ? 0.32 : /[mwMW@%]/.test(char) ? 0.86 : /[A-Z]/.test(char) ? 0.66 : 0.54), 0) * size;
const fit = (text: string, width: number, size = FONT) => {
  if (widthOf(text, size) <= width) return text;
  const chars = Array.from(text);
  while (chars.length && widthOf(`${chars.join('')}…`, size) > width) chars.pop();
  return chars.length ? `${chars.join('').trimEnd()}…` : '';
};

interface TextOptions {
  anchor?: 'start' | 'middle' | 'end';
  size?: number;
  fill?: string;
  rotate?: number;
}
const label = (x: number, y: number, text: string, { anchor = 'middle', size = FONT, fill = '#595959', rotate }: TextOptions = {}) =>
  text ? `<text x="${round(x)}" y="${round(y)}" text-anchor="${anchor}" font-size="${size}" fill="${fill}"${rotate ? ` transform="rotate(${rotate} ${round(x)} ${round(y)})"` : ''}>${escapeXml(text)}</text>` : '';
const line = (x1: number, y1: number, x2: number, y2: number, color = '#d9d9d9', width = 1) => `<line x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}" stroke="${color}" stroke-width="${width}"/>`;
const dot = (x: number, y: number, color: string, radius = 3) => `<circle cx="${round(x)}" cy="${round(y)}" r="${round(radius)}" fill="${color}"/>`;

const present = (values: Array<number | undefined>) => values.filter((number): number is number => number !== undefined);
const categoriesOf = (chart: Chart) => {
  const all = chart.groups.flatMap((group) => group.series);
  const count = Math.max(0, ...all.map((series) => series.values.length));
  const named = all.find((series) => series.categories.some(Boolean))?.categories ?? [];
  return Array.from({ length: count }, (_, index) => named[index] ?? String(index + 1));
};

export function drawChart(chart: Chart, width: number, height: number): string {
  const parts: string[] = [];
  let top = 10;
  let bottom = height - 10;
  if (chart.title) {
    parts.push(label(width / 2, top + 16, fit(chart.title, width - 20, 17), { size: 17 }));
    top += 32;
  }
  const round_ = chart.groups.every((group) => group.kind === 'pie' || group.kind === 'doughnut');
  const categories = categoriesOf(chart);
  if (chart.legend) {
    const entries = round_ ? categories.map((name, index) => ({ name, color: chart.groups[0].series[0]?.points.get(index) ?? COLORS[index % 6] })) : chart.groups.flatMap((group) => group.series).map(({ name, color }) => ({ name, color }));
    const rows: Array<Array<{ name: string; color: string; width: number }>> = [[]];
    let used = 0;
    for (const entry of entries) {
      const name = fit(entry.name, width - 60);
      const space = widthOf(name) + 32;
      if (used + space > width - 20 && used) {
        rows.push([]);
        used = 0;
      }
      rows[rows.length - 1].push({ name, color: entry.color, width: space });
      used += space;
    }
    // A long legend must not push the chart out of its own picture.
    const shown = rows.slice(0, Math.max(1, Math.floor((height * 0.35) / 18)));
    bottom -= shown.length * 18 + 4;
    shown.forEach((row, index) => {
      let x = (width - row.reduce((total, entry) => total + entry.width, 0)) / 2 + 6;
      const y = bottom + 18 * (index + 1);
      for (const entry of row) {
        parts.push(`<rect x="${round(x)}" y="${round(y - 8)}" width="9" height="9" fill="${entry.color}"/>`, label(x + 14, y, entry.name, { anchor: 'start' }));
        x += entry.width;
      }
    });
  }
  const box = { left: 14, top, right: width - 14, bottom };
  if (round_) parts.push(drawPie(chart, box));
  else if (chart.groups.every((group) => group.kind === 'radar')) parts.push(drawRadar(chart, categories, box));
  else parts.push(drawPlot(chart, categories, box));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Calibri, Carlito, 'Segoe UI', Arial, sans-serif"><rect width="${width}" height="${height}" fill="#ffffff"/>${parts.join('')}</svg>`;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function drawPie(chart: Chart, box: Box): string {
  const series = chart.groups[0]?.series ?? [];
  const rings = chart.groups[0]?.kind === 'doughnut' ? series : series.slice(0, 1);
  const x = (box.left + box.right) / 2;
  const y = (box.top + box.bottom) / 2;
  const radius = Math.max(10, Math.min(box.right - box.left, box.bottom - box.top) / 2 - 6);
  const hole = chart.groups[0]?.kind === 'doughnut' ? radius * 0.5 : 0;
  return rings
    .map((ring, index) => {
      const inner = hole + ((radius - hole) * index) / rings.length;
      const outer = hole + ((radius - hole) * (index + 1)) / rings.length;
      const total = present(ring.values).reduce((sum, number) => sum + Math.max(0, number), 0);
      let angle = -Math.PI / 2;
      return ring.values
        .map((number, at) => {
          const share = total ? Math.max(0, number ?? 0) / total : 0;
          if (!share) return '';
          const from = angle;
          // An arc cannot be a full circle.
          angle += Math.min(share, 0.99999) * Math.PI * 2;
          const point = (r: number, a: number) => `${round(x + r * Math.cos(a))} ${round(y + r * Math.sin(a))}`;
          const large = share > 0.5 ? 1 : 0;
          const path = `M${point(outer, from)}A${round(outer)} ${round(outer)} 0 ${large} 1 ${point(outer, angle)}${inner ? `L${point(inner, angle)}A${round(inner)} ${round(inner)} 0 ${large} 0 ${point(inner, from)}` : `L${round(x)} ${round(y)}`}Z`;
          const middle = (from + angle) / 2;
          const at_ = inner ? (inner + outer) / 2 : outer * 0.68;
          const text = ring.labels === 'percent' ? `${Math.round(share * 100)}%` : ring.labels === 'value' ? formatNumber(number!, ring.format) : '';
          return `<path d="${path}" fill="${ring.points.get(at) ?? COLORS[at % 6]}" stroke="#ffffff" stroke-width="1.5"/>${share > 0.03 ? label(x + at_ * Math.cos(middle), y + at_ * Math.sin(middle) + 4, text, { fill: '#ffffff' }) : ''}`;
        })
        .join('');
    })
    .join('');
}

function drawRadar(chart: Chart, categories: string[], box: Box): string {
  const series = chart.groups.flatMap((group) => group.series);
  const x = (box.left + box.right) / 2;
  const y = (box.top + box.bottom) / 2;
  const radius = Math.max(10, Math.min(box.right - box.left, box.bottom - box.top) / 2 - 20);
  const scale = scaleOf(series.flatMap((one) => present(one.values)), chart.value, 5, true);
  const at = (index: number, number: number) => {
    const angle = -Math.PI / 2 + (index / Math.max(1, categories.length)) * Math.PI * 2;
    const r = (radius * (number - scale.min)) / (scale.max - scale.min || 1);
    return [x + r * Math.cos(angle), y + r * Math.sin(angle)] as const;
  };
  const polygon = (points: ReadonlyArray<readonly [number, number]>, color: string, width: number) => `<polygon points="${points.map(([px, py]) => `${round(px)},${round(py)}`).join(' ')}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round"/>`;
  return [
    ...scale.ticks.map((tick) => polygon(categories.map((_, index) => at(index, tick)), '#d9d9d9', 1)),
    ...series.map((one) => polygon(categories.map((_, index) => at(index, one.values[index] ?? scale.min)), one.color, 2.25)),
    ...scale.ticks.map((tick) => label(x - 4, at(0, tick)[1] + 4, formatNumber(tick, chart.value.format || series[0]?.format), { anchor: 'end', size: 10 })),
    ...categories.map((name, index) => {
      const [px, py] = at(index, scale.max);
      const side = px - x;
      return label(px + Math.sign(side) * (Math.abs(side) > 4 ? 6 : 0), py + (py < y ? -6 : 14), fit(name, 110), { anchor: Math.abs(side) <= 4 ? 'middle' : side > 0 ? 'start' : 'end' });
    }),
  ].join('');
}

/** Columns, bars, lines, areas, points and prices: everything with two axes. */
function drawPlot(chart: Chart, categories: string[], box: Box): string {
  const count = Math.max(1, categories.length);
  const flat = chart.groups.some((group) => group.kind === 'bar');
  const spread = chart.groups.every((group) => group.kind === 'scatter' || group.kind === 'bubble');
  // Where each value starts and ends once it is stacked on the ones before it.
  const stacked = chart.groups.map((group) => {
    const up: number[] = [];
    const down: number[] = [];
    const total = categories.map((_, index) => group.series.reduce((sum, one) => sum + Math.abs(one.values[index] ?? 0), 0));
    return group.series.map((one) => one.values.map((number, index): [number, number] | undefined => {
      if (number === undefined) return undefined;
      if (group.grouping === 'clustered') return [0, number];
      const own = group.grouping === 'percent' ? (total[index] ? number / total[index] : 0) : number;
      const sums = own < 0 ? down : up;
      const from = sums[index] ?? 0;
      sums[index] = from + own;
      return [from, from + own];
    }));
  });
  const scaleFor = (secondary: boolean) => {
    const used = chart.groups.map((group, index) => ({ group, spans: stacked[index] })).filter(({ group }) => group.secondary === secondary);
    const solid = used.some(({ group }) => group.kind !== 'line' && group.kind !== 'scatter' && group.kind !== 'bubble' && group.kind !== 'stock');
    const percent = used.length > 0 && used.every(({ group }) => group.grouping === 'percent');
    const axis = secondary ? chart.second : chart.value;
    const size = flat ? (box.right - box.left) / 90 : (box.bottom - box.top) / 38;
    // Bars and areas fill from zero; for lines and points only the values themselves count.
    const values = used.flatMap(({ spans }) => spans.flat().flatMap((span) => (span ? (solid ? span : [span[1]]) : [])));
    const scale = scaleOf(values, percent ? { ...axis, max: axis.max ?? 1 } : axis, Math.min(8, size), solid);
    const format = axis.format || (percent ? '0%' : used[0]?.group.series.find((one) => one.format)?.format) || '';
    return { scale, used: used.length > 0, axis, text: (tick: number) => formatNumber(tick, format) };
  };
  const main = scaleFor(false);
  const other = scaleFor(true);
  const xs = spread ? scaleOf(chart.groups.flatMap((group) => group.series.flatMap((one) => present(one.x.length ? one.x : one.values.map((_, index) => index + 1)))), chart.category, Math.min(8, (box.right - box.left) / 80), false) : undefined;

  const plot = { ...box };
  const valueWidth = (side: typeof main) => (side.axis.hidden ? 0 : Math.max(...side.scale.ticks.map((tick) => widthOf(side.text(tick)))) + 8);
  const nameWidth = Math.min((box.right - box.left) * 0.35, Math.max(0, ...categories.map((name) => widthOf(name))) + 8);
  plot.left += (flat ? (chart.category.hidden ? 0 : nameWidth) : valueWidth(main)) + ((flat ? chart.category : chart.value).title ? 18 : 0);
  if (other.used && !flat) plot.right -= valueWidth(other) + (chart.second.title ? 18 : 0);
  plot.bottom -= ((flat ? chart.value : chart.category).hidden ? 0 : 20) + ((flat ? chart.value : chart.category).title ? 18 : 0);
  plot.top += 6;
  const across = Math.max(1, plot.right - plot.left);
  const down = Math.max(1, plot.bottom - plot.top);
  const out: string[] = [];
  const place = (number: number, { min, max }: Scale) => Math.max(0, Math.min(1, (number - min) / (max - min || 1)));
  const valueY = (number: number, scale: Scale) => plot.bottom - down * place(number, scale);
  const valueX = (number: number, scale: Scale) => plot.left + across * place(number, scale);
  // Lines and areas alone start on the axis in Word only for areas; everything else sits in the middle of its slot.
  const edge = chart.groups.every((group) => group.kind === 'area') && count > 1;
  const categoryX = (index: number) => (edge ? plot.left + (across * index) / (count - 1) : plot.left + (across * (index + 0.5)) / count);

  for (const tick of main.scale.ticks) {
    if (flat) out.push(line(valueX(tick, main.scale), plot.top, valueX(tick, main.scale), plot.bottom), main.axis.hidden ? '' : label(valueX(tick, main.scale), plot.bottom + 16, main.text(tick)));
    else out.push(line(plot.left, valueY(tick, main.scale), plot.right, valueY(tick, main.scale)), main.axis.hidden ? '' : label(plot.left - 6, valueY(tick, main.scale) + 4, main.text(tick), { anchor: 'end' }));
  }
  if (other.used && !flat && !other.axis.hidden) for (const tick of other.scale.ticks) out.push(label(plot.right + 6, valueY(tick, other.scale) + 4, other.text(tick), { anchor: 'start' }));

  const bars = chart.groups.map((group, index) => ({ group, index })).filter(({ group }) => group.kind === 'bar' || group.kind === 'column');
  const slots = bars.reduce((total, { group }) => total + (group.grouping === 'clustered' ? group.series.length : 1), 0) || 1;
  const slot = (flat ? down : across) / count;
  const thick = (slot * 0.68) / slots;
  let used = 0;
  const later: string[] = [];
  chart.groups.forEach((group, index) => {
    const { scale } = group.secondary ? other : main;
    const spans = stacked[index];
    const value = (one: Series, at: number, x: number, y: number, anchor: TextOptions['anchor'] = 'middle') => {
      if (one.labels && one.values[at] !== undefined) later.push(label(x, y, formatNumber(one.values[at]!, one.format), { anchor, size: 10.5, fill: '#404040' }));
    };
    if (group.kind === 'bar' || group.kind === 'column') {
      group.series.forEach((one, position) => {
        const at = used + (group.grouping === 'clustered' ? position : 0);
        spans[position].forEach((span, category) => {
          if (!span) return;
          const offset = slot * 0.16 + at * thick;
          const color = one.points.get(category) ?? one.color;
          const inside = group.grouping !== 'clustered';
          if (flat) {
            // Word puts the first category at the bottom of a bar chart.
            const y = plot.bottom - slot * category - offset - thick;
            const [from, to] = [valueX(span[0], scale), valueX(span[1], scale)];
            out.push(`<rect x="${round(Math.min(from, to))}" y="${round(y)}" width="${round(Math.abs(to - from))}" height="${round(Math.max(0.5, thick * 0.94))}" fill="${color}"/>`);
            value(one, category, inside ? (from + to) / 2 : to + (span[1] < 0 ? -4 : 4), y + thick / 2 + 4, inside ? 'middle' : span[1] < 0 ? 'end' : 'start');
          } else {
            const x = plot.left + slot * category + offset;
            const [from, to] = [valueY(span[0], scale), valueY(span[1], scale)];
            out.push(`<rect x="${round(x)}" y="${round(Math.min(from, to))}" width="${round(Math.max(0.5, thick * 0.94))}" height="${round(Math.abs(to - from))}" fill="${color}"/>`);
            value(one, category, x + thick / 2, inside ? (from + to) / 2 + 4 : to + (span[1] < 0 ? 13 : -4));
          }
        });
      });
      used += group.grouping === 'clustered' ? group.series.length : 1;
    } else if (group.kind === 'stock') {
      categories.forEach((_, category) => {
        const prices = present(group.series.map((one) => one.values[category]));
        if (!prices.length) return;
        const x = categoryX(category);
        out.push(line(x, valueY(Math.min(...prices), scale), x, valueY(Math.max(...prices), scale), '#595959', 1.5));
        const close = group.series[group.series.length - 1].values[category];
        const open = group.series.length > 3 ? group.series[0].values[category] : undefined;
        if (close !== undefined) out.push(line(x, valueY(close, scale), x + Math.min(8, slot * 0.3), valueY(close, scale), '#595959', 1.5));
        if (open !== undefined) out.push(line(x - Math.min(8, slot * 0.3), valueY(open, scale), x, valueY(open, scale), '#595959', 1.5));
      });
    } else {
      // Areas behind each other: the first series is at the back.
      group.series.forEach((one, position) => {
        const runs: Array<Array<[number, number, number, number]>> = [[]];
        spans[position].forEach((span, category) => {
          if (!span) {
            runs.push([]);
            return;
          }
          const x = xs ? valueX(one.x[category] ?? category + 1, xs) : categoryX(category);
          runs[runs.length - 1].push([x, valueY(span[1], scale), valueY(span[0], scale), category]);
          value(one, category, x, valueY(span[1], scale) - 7);
        });
        for (const run of runs) {
          if (!run.length) continue;
          const path = run.map(([x, y]) => `${round(x)} ${round(y)}`).join('L');
          if (group.kind === 'area') out.push(`<path d="M${path}L${[...run].reverse().map(([x, , base]) => `${round(x)} ${round(base)}`).join('L')}Z" fill="${one.color}"${group.grouping === 'clustered' && group.series.length > 1 ? ' fill-opacity="0.75"' : ''}/>`);
          else {
            if (group.lines && group.kind !== 'bubble' && run.length > 1) out.push(`<path d="M${path}" fill="none" stroke="${one.color}" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round"/>`);
            if (group.kind !== 'line' || run.length === 1) out.push(...run.map(([x, y]) => dot(x, y, one.color, group.kind === 'bubble' ? 8 : 3.5)));
          }
        }
      });
    }
  });
  out.push(...later);

  // The line the bars stand on, where zero is.
  if (flat) out.push(line(valueX(Math.max(main.scale.min, Math.min(0, main.scale.max)), main.scale), plot.top, valueX(Math.max(main.scale.min, Math.min(0, main.scale.max)), main.scale), plot.bottom, '#bfbfbf'));
  else out.push(line(plot.left, valueY(Math.max(main.scale.min, Math.min(0, main.scale.max)), main.scale), plot.right, valueY(Math.max(main.scale.min, Math.min(0, main.scale.max)), main.scale), '#bfbfbf'));
  if (!chart.category.hidden) {
    if (xs) for (const tick of xs.ticks) out.push(label(valueX(tick, xs), plot.bottom + 16, formatNumber(tick, chart.category.format)));
    else if (flat) categories.forEach((name, index) => out.push(slot >= 9 || index % Math.ceil(12 / slot) === 0 ? label(plot.left - 6, plot.bottom - slot * (index + 0.5) + 4, fit(name, nameWidth), { anchor: 'end' }) : ''));
    else {
      // Every label when they fit, or else every second, third...
      const widest = Math.min(90, Math.max(...categories.map((name) => widthOf(name)), 1) + 8);
      const every = Math.max(1, Math.ceil(Math.min(widest, 60) / slot));
      categories.forEach((name, index) => out.push(index % every === 0 ? label(categoryX(index), plot.bottom + 16, fit(name, slot * every - 4)) : ''));
    }
  }
  const [under, beside] = flat ? [chart.value, chart.category] : [chart.category, chart.value];
  if (under.title) out.push(label((plot.left + plot.right) / 2, box.bottom - 2, fit(under.title, across)));
  if (beside.title) out.push(label(box.left + 8, (plot.top + plot.bottom) / 2, fit(beside.title, down), { rotate: -90 }));
  if (other.used && !flat && chart.second.title) out.push(label(box.right - 4, (plot.top + plot.bottom) / 2, fit(chart.second.title, down), { rotate: 90 }));
  return out.join('');
}

// ---- as words and as a table --------------------------------------------------------------

/** What a screen reader says: the kind, the title, and the numbers when there are few enough to listen to. */
export function describeChart(chart: Chart): string {
  const series = chart.groups.flatMap((group) => group.series);
  const kinds = [...new Set(chart.groups.map((group) => NAMES[group.kind]))].map((name, index) => (index ? name.toLowerCase() : name)).join(' and ');
  const categories = categoriesOf(chart);
  const head = `${kinds || 'Chart'}${chart.title ? `: ${chart.title}` : ''}.`;
  const spread = chart.groups.some((group) => group.kind === 'scatter' || group.kind === 'bubble');
  if (series.reduce((total, one) => total + one.values.length, 0) > 24) return `${head} ${series.map((one) => one.name).join(', ')}, ${categories.length} points${categories.length && !spread ? ` from ${categories[0]} to ${categories[categories.length - 1]}` : ''}.`;
  return `${head} ${series.map((one) => `${one.name}: ${one.values.map((number, index) => (number === undefined ? '' : spread ? `(${categories[index]}, ${formatNumber(number, one.format)})` : `${categories[index]} ${formatNumber(number, one.format)}`)).filter(Boolean).join(', ')}.`).join(' ')}`;
}

export function chartTable(chart: Chart): Block[] {
  const series = chart.groups.flatMap((group) => group.series);
  const cell = (text: string, header?: boolean): TableCellNode => ({ ...(header ? { header } : {}), children: [{ type: 'paragraph', children: text ? [{ type: 'text', text }] : [] }] });
  const rows = categoriesOf(chart).map((name, index) => ({ cells: [cell(name), ...series.map((one) => cell(one.values[index] === undefined ? '' : formatNumber(one.values[index]!, one.format)))] }));
  if (!rows.length) return [];
  return [
    ...(chart.title ? [{ type: 'paragraph', children: [{ type: 'text', text: chart.title, marks: ['bold'] }] } as Block] : []),
    { type: 'table', rows: [{ cells: [cell(chart.category.title, true), ...series.map((one) => cell(one.name, true))] }, ...rows] },
  ];
}
