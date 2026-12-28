import { writePdf, type PdfOptions } from '../index.js';
import { sniff } from '../image.js';
import { parsePath } from '../svg.js';
import { parsePdf } from './parse.js';

const wrap = (inner: string, attrs = 'viewBox="0 0 100 50"') => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${inner}</svg>`;
async function draw(svg: string, options: PdfOptions = {}, alt = 'a drawing') {
  const src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  const result = await writePdf({ type: 'doc', children: [{ type: 'paragraph', children: [{ type: 'image', src, alt }] }] }, { compress: false, ...options });
  const pdf = parsePdf(result.data);
  return { ...result, pdf, content: pdf.pages[0].content };
}

describe('SVG images', () => {
  it('are drawn as vectors inside a Figure with its alt text', async () => {
    const { pdf, content, warnings } = await draw(wrap('<rect x="1" y="2" width="30" height="20" fill="#ff0000"/>'));
    expect(warnings).toEqual([]);
    expect(content).toMatch(/\/Figure <<\/MCID 0>> BDC\nq 72 [\d.]+ 75 37\.5 re W n/);
    expect(content).toContain('1 0 0 rg 1 2 m 31 2 l 31 22 l 1 22 l h f');
    expect(pdf.text).not.toContain('/Subtype /Image');
    expect(pdf.text).toContain('/Alt (a drawing)');
  });

  it('take their size from width and height, or the viewBox', async () => {
    const size = async (attrs: string) => /q 72 [\d.]+ ([\d.]+ [\d.]+) re W n/.exec((await draw(wrap('', attrs))).content)![1];
    expect(await size('width="200" height="100"')).toBe('150 75');
    expect(await size('width="2in" height="1in"')).toBe('144 72');
    expect(await size('width="200" viewBox="0 0 10 20"')).toBe('150 300');
    expect(await size('width="100%" viewBox="0 0 100 40"')).toBe('75 30');
    expect(await size('')).toBe('225 112.5');
  });

  it('follow attributes, style rules, then the style attribute', async () => {
    const { content } = await draw(wrap('<style>/* x */ @media print{rect{fill:pink}} .a{fill:lime} g > .b, #none{fill:#00f} circle:hover{fill:red}</style><rect fill="red" width="1" height="1"/><rect class="a" fill="red" width="2" height="2"/><g fill="yellow"><rect class="b" width="3" height="3"/><rect class="a" style="fill:rgb(0 0 0 / 50%)" width="4" height="4"/><rect width="5" height="5"/></g>'));
    const fills = Array.from(content.matchAll(/([\d.]+ [\d.]+ [\d.]+) rg 0 0 m (\d)/g), ([, color, size]) => [size, color]);
    expect(fills).toEqual([['1', '1 0 0'], ['2', '0 1 0'], ['3', '0 0 1'], ['4', '0 0 0'], ['5', '1 1 0']]);
    expect(content).toContain('gs');
  });

  it('have gradients, fading ones too, dashes, clipping, markers and use', async () => {
    const { pdf, content, warnings } = await draw(
      wrap(`<defs><linearGradient id="a"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient>
        <linearGradient id="b" href="#a" x2="0" y2="1"/><radialGradient id="c"><stop offset="0" stop-color="red"/><stop offset=".5"/><stop offset="1" stop-opacity="0"/></radialGradient>
        <clipPath id="d"><circle r="9"/></clipPath><marker id="m" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L4 2L0 4z"/></marker><g id="u"><rect width="7" height="7"/></g></defs>
        <rect width="9" height="9" fill="url(#a)"/><rect width="9" height="9" fill="url(#b)"/><rect width="9" height="9" fill="url(#c)" clip-path="url(#d)"/>
        <path d="M1 1L9 9" stroke="black" stroke-dasharray="2 1" marker-end="url(#m)"/><use href="#u" x="5"/>`),
    );
    expect(warnings).toEqual([]);
    expect(pdf.text).toContain('/ShadingType 2');
    expect(pdf.text).toContain('/ShadingType 3');
    expect(pdf.text).toContain('/S /Luminosity');
    expect(content).toContain('[2 1] 0 d');
    expect(content).toContain('1 0 0 1 5 0 cm');
    expect(content.match(/ sh Q/g)).toHaveLength(3);
    // Every q has its Q.
    expect(content.match(/(?:^|\s)q(?=\s)/g)!.length).toBe(content.match(/(?:^|\s)Q(?=\s|$)/g)!.length);
  });

  it('write text as text, aligned and spaced', async () => {
    const { pdf, content } = await draw(wrap('<text x="50" y="20" text-anchor="middle" font-size="10">Total <tspan font-weight="bold">42</tspan></text><text letter-spacing="2" y="9">wide</text>'));
    expect(pdf.pages[0].text.split('\n')).toEqual(['Total', '42', 'wide']);
    expect(pdf.text).toContain('/BaseFont /Helvetica-Bold');
    expect(content).toContain('2 Tc');
    const [first, second] = Array.from(content.matchAll(/1 0 0 1 ([\d.]+) [\d.]+ Tm/g), ([, x]) => Number(x));
    expect(first).toBeCloseTo(50 - (22.78 + 2.78 + 11.12) / 2, 0);
    expect(second - first).toBeCloseTo(25, 0);
  });

  it('go through rasterizeImage when a part cannot be drawn, else say what is missing', async () => {
    const svg = wrap('<filter id="f"/><rect width="9" height="9" filter="url(#f)"/>');
    const asked: string[] = [];
    const { warnings, content } = await draw(svg, { rasterizeImage: async (_, type) => void asked.push(type) });
    expect(asked).toEqual(['image/svg+xml']);
    expect(warnings).toEqual(['SVG images were drawn without their filters']);
    expect(content).toContain('0 0 m 9 0 l');
  });

  it('cannot run away: loops, floods and nonsense end', async () => {
    const levels = Array.from({ length: 12 }, (_, index) => `<g id="l${index}">${`<use href="#l${index + 1}"/>`.repeat(10)}</g>`).join('');
    for (const inner of ['<g id="a"><use href="#a"/></g>', `<defs>${levels}</defs><use href="#l0"/>`, '<path d="M nonsense 1 1 1"/><path d="L5 5"/><circle r="-1"/><polygon points="1"/><rect width="NaN"/>', '<linearGradient id="g" href="#g"/><rect width="5" height="5" fill="url(#g)"/>']) {
      const { content } = await draw(wrap(inner));
      expect(content).not.toMatch(/NaN|undefined|Infinity|\de-\d/);
    }
  });

  it('are known by what is inside, whatever stands before it', () => {
    const type = (text: string) => sniff(new TextEncoder().encode(text));
    expect(type('<?xml version="1.0"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN"\n "http://x">\n<!-- Generated by graphviz -->\n<svg width="1">')).toBe('image/svg+xml');
    expect(type('<svg:svg xmlns:svg="x">')).toBe('image/svg+xml');
    expect(type('<html><svg></svg></html>')).toBeUndefined();
  });
});

describe('path data', () => {
  it('reads every command, relative ones and compact numbers', () => {
    expect(parsePath('M10-20.5.5.5l1 1V9')).toEqual([['m', 10, -20.5], ['l', 0.5, 0.5], ['l', 1.5, 1.5], ['l', 1.5, 9]]);
    expect(parsePath('m1 1 2 0h3v4H0V9z')).toEqual([['m', 1, 1], ['l', 3, 1], ['l', 6, 1], ['l', 6, 5], ['l', 0, 5], ['l', 0, 9], ['h']]);
    expect(parsePath('M0 0C1 1 2 2 3 3S5 5 6 6')[2]).toEqual(['c', 4, 4, 5, 5, 6, 6]);
    expect(parsePath('M0 0Q3 0 3 3T6 6')).toHaveLength(3);
    const arc = parsePath('M0 0a5 5 0 0110 0');
    expect(arc).toHaveLength(3);
    expect(arc[2].slice(-2)).toEqual([10, 0]);
    expect(arc[1].slice(-2).map((value) => Math.round(Number(value)))).toEqual([5, -5]);
  });
});
