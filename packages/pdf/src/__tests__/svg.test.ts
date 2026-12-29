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
    const svg = wrap('<foreignObject width="9" height="9"><iframe src="x"/></foreignObject><rect width="9" height="9"/>');
    const asked: string[] = [];
    const { warnings, pdf } = await draw(svg, { rasterizeImage: async (_, type) => void asked.push(type) });
    expect(asked).toEqual(['image/svg+xml']);
    expect(warnings).toEqual(['SVG images were drawn without their HTML content']);
    expect(pdf.text).toContain('0 0 m 9 0 l');
  });

  it('have masks, blending, and groups that fade as one', async () => {
    const { pdf, content, warnings } = await draw(
      wrap(`<mask id="m"><rect width="50" height="50" fill="white"/></mask><mask id="a" mask-type="alpha" maskContentUnits="objectBoundingBox"><circle r="1"/></mask>
        <rect width="20" height="10" mask="url(#m)"/><rect width="20" height="10" mask="url(#a)"/><rect width="5" height="5" style="mix-blend-mode:color-dodge"/>
        <g opacity=".5"><rect width="9" height="9" fill="red"/><rect x="5" width="9" height="9" fill="blue"/></g>`),
    );
    expect(warnings).toEqual([]);
    expect(pdf.text).toContain('/S /Luminosity');
    expect(pdf.text).toContain('/S /Alpha');
    expect(pdf.text).toContain('/BM /ColorDodge');
    // Both squares are in one form, and it is the form that fades.
    expect(pdf.text).toMatch(/\/Group <<\/S \/Transparency[\s\S]*1 0 0 rg[^/]*0 0 1 rg/);
    expect(content).toMatch(/\/G\d+ gs\n\/X\d+ Do/);
  });

  it('repeat patterns, on lines and letters too', async () => {
    const { pdf, content, warnings } = await draw(
      wrap(`<pattern id="p" width="10" height="5" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="lime"/></pattern><pattern id="q" href="#p" x="3" patternTransform="scale(2)"/>
        <linearGradient id="g" x2=".25" spreadMethod="reflect"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient>
        <rect width="40" height="20" fill="url(#p)"/><path d="M0 0H50" stroke="url(#q)"/><path d="M0 9H50V20" fill="none" stroke="url(#g)"/><text y="20" fill="url(#g)">Letters</text>`),
    );
    expect(warnings).toEqual([]);
    // Four columns in a row, and four rows.
    expect(pdf.text).toMatch(/\/X\d+ Do 1 0 0 1 10 0 cm \/X\d+ Do 1 0 0 1 10 0 cm \/X\d+ Do 1 0 0 1 10 0 cm \/X\d+ Do/);
    expect(content).toMatch(/\/X\d+ Do(?: 1 0 0 1 0 5 cm \/X\d+ Do){3}\n/);
    expect(content).toContain('7 Tr');
    expect(pdf.pages[0].text).toContain('Letters');
    // There and back again: red and blue are reached in turn, in steps of one length.
    const [, bounds] = /\/Bounds \[([^\]]+)\]/.exec(pdf.text)!;
    const steps = bounds.split(' ').map(Number);
    expect(steps.length).toBeGreaterThan(3);
    steps.forEach((step, index) => expect(step).toBeCloseTo((index + 1) / (steps.length + 1), 3));
  });

  it('have shadows, blurs and other filters without pixels', async () => {
    const asked: string[] = [];
    const filters = [
      '<feDropShadow dx="2" dy="2" stdDeviation="1"/>',
      '<feGaussianBlur in="SourceAlpha" stdDeviation="2"/><feOffset dx="1" result="o"/><feFlood flood-color="red" flood-opacity=".5"/><feComposite in2="o" operator="in"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>',
      '<feColorMatrix type="hueRotate" values="90"/><feComponentTransfer><feFuncA type="linear" slope=".5"/></feComponentTransfer>',
    ];
    for (const inner of filters) {
      const { warnings, pdf } = await draw(wrap(`<filter id="f">${inner}</filter><g filter="url(#f)"><rect width="30" height="20" fill="teal"/><text y="9">Once</text></g>`), { rasterizeImage: async (_, type) => void asked.push(type) });
      expect(warnings).toEqual([]);
      expect(pdf.text).not.toMatch(/NaN|undefined|Infinity/);
    }
    for (const value of ['drop-shadow(1px 2px 3px rgba(0, 0, 0, .5))', 'blur(2px)', 'grayscale(1) contrast(150%)', 'sepia()', 'hue-rotate(.5turn)', 'opacity(40%)']) {
      expect((await draw(wrap(`<rect width="30" height="20" fill="teal" style="filter:${value}"/>`), { rasterizeImage: async (_, type) => void asked.push(type) })).warnings).toEqual([]);
    }
    expect(asked).toEqual([]);
    // Colours are changed, not covered: grey is 0.2126 of red, as browsers have it.
    const grey = await draw(wrap('<rect width="30" height="20" fill="red" style="filter:grayscale(1)"/><rect width="9" height="9" fill="red" style="filter:invert(1)"/>'));
    expect(grey.pdf.text).toContain('0.213 0.213 0.213 rg');
    expect(grey.pdf.text).toContain('0 1 1 rg');
  });

  it('have the HTML labels of diagram tools, as text', async () => {
    const label = '<div xmlns="http://www.w3.org/1999/xhtml" style="display:table-cell;text-align:center;width:80px"><p style="margin:0;background-color:#fde">Christmas <b>shopping</b><br/>second line</p></div>';
    const { pdf, content, warnings } = await draw(wrap(`<foreignObject x="5" y="5" width="80" height="40" font-size="8">${label}</foreignObject><switch><foreignObject><table/></foreignObject><text y="9">Fallback</text></switch>`));
    expect(warnings).toEqual([]);
    expect(pdf.pages[0].text.replace(/\s+/g, ' ')).toBe('Christmas shopping second line Fallback');
    expect(content).toContain('1 0.867 0.933 rg');
    const film = await draw(wrap('<foreignObject width="9" height="9"><object/></foreignObject>'), { rasterizeImage: async () => undefined });
    expect(film.warnings).toEqual(['SVG images were drawn without their HTML content']);
  });

  /** What stands where: the text of an HTML label, with its place from the left and the top. */
  const places = async (html: string) => {
    const { pdf, warnings, content } = await draw(wrap(`<foreignObject width="100" height="50" font-size="5"><div xmlns="http://www.w3.org/1999/xhtml">${html}</div></foreignObject>`));
    expect(warnings).toEqual([]);
    expect(pdf.text).not.toMatch(/NaN|undefined|Infinity/);
    return { content, text: pdf.pages[0].text.replace(/\s+/g, ' ').trim() };
  };

  it('lay out tables, with spans, borders and the heading first', async () => {
    const cell = 'style="border:1px solid #f00;padding:2px"';
    const { content, text } = await places(`<table style="border-collapse:collapse;width:100px"><tbody><tr><td rowspan="2" ${cell}>A</td><td ${cell}>B</td></tr><tr><td ${cell}>C</td></tr></tbody><thead><tr><th colspan="2" ${cell}>Head</th></tr></thead></table>`);
    expect(text).toBe('Head A B C');
    // Five cells... four boxes with four lines each, drawn on the edges they share.
    expect(content.match(/1 0 0 RG 1 w/g)).toHaveLength(16);
    // The heading spans the whole table.
    expect(content).toMatch(/0 0 m 100 0 l|-0\.5 0 m 100\.5 0 l/);
    expect((await places('<table border="1" cellpadding="2"><tr><td>x</td><td><table><tr><td>in</td></tr></table></td></tr></table>')).text).toBe('x in');
    expect((await places('<table><caption>Title</caption><colgroup><col width="50%"/><col/></colgroup><tr><td>1</td><td>2</td></tr></table><table></table><table><tr></tr></table>')).text).toBe('Title 1 2');
  });

  it('show form fields as they look', async () => {
    const { content, text } = await places(`<form><fieldset><legend>Who</legend><input value="Asha"/><input type="checkbox" checked=""/><input type="radio"/><input type="hidden" value="no"/></fieldset>
      <select><option>One</option><option selected="">Two</option></select><button>Save</button><input type="submit"/><textarea>Long
text</textarea><input type="password" value="abc"/><input type="range"/><progress value=".5"></progress><meter value=".2"></meter><input type="color" value="#00ff00"/><input placeholder="Find"/><select multiple=""><option>Many</option></select></form>`);
    expect(text).toBe('Who Asha Two Save Submit Long text Find Many');
    expect(content).toContain('0 0.459 1 rg');
    expect(content).toContain('0 1 0 rg');
  });

  it('put flex children, badges and pictures in rows', async () => {
    const icon = `data:image/svg+xml,${encodeURIComponent(wrap('<rect width="3" height="3" fill="#123456"/>'))}`;
    const { content, text } = await places(`<div style="display:flex;justify-content:space-between"><span>Left</span><span>Right</span></div><p>A <span style="display:inline-block;background:#abcdef;border-radius:2px;padding:1px">badge</span> x<sup>2</sup> <img src="${icon}" width="8" height="4"/></p>`);
    expect(text).toBe('Left Right A badge x2');
    expect(content).toContain('0.671 0.804 0.937 rg');
    expect(content).toContain('0.071 0.204 0.337 rg');
  });

  it('are lit and pushed around by noise, and by themselves when the outlines of their letters are at hand', async () => {
    const noise = '<feTurbulence type="fractalNoise" baseFrequency=".1" numOctaves="2" result="n"/>';
    const light = '<feDistantLight azimuth="45" elevation="60"/>';
    const filtered = async (filter: string, opacity = 0.5) => {
      const asked: string[] = [];
      const result = await draw(wrap(`<filter id="f">${filter}</filter><g filter="url(#f)"><rect width="30" height="20" fill="red"/><rect x="20" y="5" width="30" height="20" fill="blue" opacity="${opacity}"/><text y="40">Once</text></g>`), { rasterizeImage: async (_, type) => void asked.push(type) });
      expect(result.pdf.text).not.toMatch(/NaN|undefined|Infinity/);
      return asked.length ? undefined : result;
    };
    const lit = (color: string) => filtered(`${noise}<feGaussianBlur stdDeviation="1"/><feDiffuseLighting surfaceScale="2" lighting-color="${color}">${light}</feDiffuseLighting>`);
    expect((await lit('white'))!.pdf.text).toMatch(/\/Subtype \/Image[^>]*\/DeviceGray/);
    expect((await lit('red'))!.pdf.text).toMatch(/\/Subtype \/Image[^>]*\/DeviceRGB/);
    for (const source of ['<fePointLight x="10" y="10" z="20"/>', '<feSpotLight x="10" y="10" z="30" pointsAtX="20" pointsAtY="20" pointsAtZ="0" limitingConeAngle="30"/>']) {
      expect(await filtered(`${noise}<feSpecularLighting surfaceScale="5" specularExponent="10">${source}</feSpecularLighting><feComposite in2="SourceGraphic" operator="arithmetic" k1="1"/>`)).toBeDefined();
    }
    const move = `${noise}<feDisplacementMap in="SourceGraphic" in2="n" scale="8" xChannelSelector="R" yChannelSelector="G"/>`;
    const rough = await filtered(move, 1);
    const pieces = rough!.pdf.text.match(/ re W n\n1 0 0 1/g)!.length;
    expect(pieces).toBeGreaterThan(20);
    // The words can be found and copied once: all pieces but the first are marked as having none.
    expect(rough!.pdf.text.match(/\/ActualText \(\)/g)).toHaveLength(pieces - 1);
    expect(rough!.warnings).toEqual([]);
    expect((await filtered(move))!.pdf.text).toContain('/Luminosity');
    // Standard fonts are not in the file, so their letters have no outlines to work with.
    expect(await filtered(`<feDiffuseLighting in="SourceAlpha">${light}</feDiffuseLighting>`)).toBeUndefined();
    expect(await filtered('<feDisplacementMap in="SourceGraphic" in2="SourceGraphic" scale="8"/>')).toBeUndefined();
  });

  it('get thicker and thinner, and have noise as a picture', async () => {
    const pixels = (warnings: string[]) => expect(warnings).toEqual([]);
    const thick = await draw(wrap('<filter id="f"><feMorphology operator="dilate" radius="2 1"/></filter><g filter="url(#f)"><rect width="9" height="9" fill="red"/><text y="20">Once</text></g>'));
    pixels(thick.warnings);
    expect(thick.pdf.text).toContain('/BM /Lighten');
    const thin = await draw(wrap('<filter id="f"><feMorphology radius="1"/></filter><rect width="9" height="9" filter="url(#f)"/>'));
    expect(thin.pdf.text).toContain('/BM /Darken');
    const noise = async (rest: string) => draw(wrap(`<filter id="f" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".2" numOctaves="2" result="n"/>${rest}</filter><rect width="40" height="20" filter="url(#f)"/>`));
    const colored = await noise('');
    pixels(colored.warnings);
    expect(colored.pdf.text).toMatch(/\/Subtype \/Image\/Width \d+\/Height \d+\/ColorSpace \/DeviceRGB/);
    // Grey ones take a third of the room, and opaque ones have no mask.
    const grey = await noise('<feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0" intercept="1"/></feComponentTransfer><feComposite in2="SourceGraphic" operator="in"/>');
    pixels(grey.warnings);
    expect(grey.pdf.text).toMatch(/\/Subtype \/Image\/Width \d+\/Height \d+\/ColorSpace \/DeviceGray/);
    expect(grey.pdf.text.match(/\/Subtype \/Image/g)).toHaveLength(1);
  });

  it('write text along a path, letter by letter, and with an outline', async () => {
    const { pdf, content } = await draw(
      wrap('<path id="p" d="M0 40H20V0" fill="none"/><text font-size="10"><textPath href="#p">abcdef and much more that does not fit</textPath></text><text x="1 11 21" y="9">xyz</text><text y="30" stroke="red" stroke-width="2" paint-order="stroke">Halo</text><text y="48" text-decoration="underline">Under</text>'),
    );
    // The path turns up after 20 units: letters there stand on their side.
    expect(content).toMatch(/0 -1 1 0 20 [\d.]+ cm/);
    expect(Array.from(content.matchAll(/1 0 0 1 (1|11|21) [\d.]+ Tm/g), ([, x]) => x)).toEqual(['1', '11', '21']);
    expect(pdf.pages[0].text).not.toContain('fit');
    // The halo is a mask, so the word is in the text once.
    expect(pdf.pages[0].text.match(/Halo/g)).toHaveLength(1);
    expect(pdf.text).toContain('1 Tr');
  });

  it('show the pictures they link to, and say so when they cannot', async () => {
    const inner = `data:image/svg+xml,${encodeURIComponent(wrap('<rect width="3" height="3" fill="#123456"/>'))}`;
    const svg = wrap(`<image href="/logo.svg" width="20" height="10"/><image href="${inner}" width="20" height="10"/>`);
    const load = async (src: string) => (src.startsWith('data:') ? new TextEncoder().encode(decodeURIComponent(src.slice(src.indexOf(',') + 1))) : new TextEncoder().encode(wrap('<rect width="3" height="3" fill="#abcdef"/>')));
    const shown = await draw(svg, { loadImage: load });
    expect(shown.warnings).toEqual([]);
    expect(shown.content).toContain('0.071 0.204 0.337 rg');
    expect(shown.content).toContain('0.671 0.804 0.937 rg');
    const { warnings, content } = await draw(svg, { loadImage: async (src) => (src === '/logo.svg' ? undefined : load(src)) });
    expect(warnings).toEqual(['Pictures that SVG images link to could not be loaded']);
    expect(content).toContain('0.071 0.204 0.337 rg');
  });

  it('cannot run away: loops, floods and nonsense end', async () => {
    const levels = Array.from({ length: 12 }, (_, index) => `<g id="l${index}">${`<use href="#l${index + 1}"/>`.repeat(10)}</g>`).join('');
    for (const inner of ['<g id="a"><use href="#a"/></g>', `<defs>${levels}</defs><use href="#l0"/>`, '<path d="M nonsense 1 1 1"/><path d="L5 5"/><circle r="-1"/><polygon points="1"/><rect width="NaN"/>', '<linearGradient id="g" href="#g"/><rect width="5" height="5" fill="url(#g)"/>',
      '<mask id="m"><rect width="9" height="9" mask="url(#m)"/></mask><rect width="9" height="9" mask="url(#m)"/>', '<pattern id="p" width="1" height="1"><rect width="9" height="9" fill="url(#p)"/></pattern><rect width="9" height="9" fill="url(#p)"/>',
      '<pattern id="p" width=".001" height=".001" patternUnits="userSpaceOnUse"><path d="M0 0H1"/></pattern><rect width="99" height="49" fill="url(#p)"/>', ...['<table>', '<div style="display:flex">', '<span style="display:inline-block">', '<div style="display:grid">', '<div style="display:flex;flex-direction:column">', '<div style="float:left">', '<div style="position:absolute">'].map((open) => {
        const close = `</${/\w+/.exec(open)![0]}>`;
        const cell = open === '<table>' ? ['<tr><td>', '</td></tr>'] : ['', ''];
        return `<foreignObject width="50" height="50">${(open + cell[0]).repeat(40)}x${(cell[1] + close).repeat(40)}</foreignObject>`;
      }),
      '<foreignObject width="50" height="50"><table><tr><td colspan="99999999" rowspan="99999999">x</td><td rowspan="0" width="1e9">y</td></tr></table></foreignObject>',
      `<filter id="f"><feTurbulence baseFrequency="1e9" numOctaves="1e9" seed="-1e99" stitchTiles="stitch"/></filter>${'<rect width="99" height="49" filter="url(#f)"/>'.repeat(20)}`,
      '<filter id="f" x="-1e6" y="-1e6" width="1e9" height="1e9"><feTurbulence baseFrequency=".1" result="n"/><feGaussianBlur stdDeviation="1e6"/><feSpecularLighting surfaceScale="1e99" specularExponent="-5"><feSpotLight x="1e99" z="x"/></feSpecularLighting><feDisplacementMap in="SourceGraphic" in2="n" scale="1e9"/></filter><rect width="9" height="9" filter="url(#f)"/>',
      '<filter id="f"/><rect width="9" height="9" filter="url(#f)"/><g filter="url(#f)"/><g style="filter:blur(2px)"/>',
      `<filter id="f"><feGaussianBlur stdDeviation="2"/></filter>${'<g filter="url(#f)">'.repeat(30)}<rect width="9" height="9"/>${'</g>'.repeat(30)}`]) {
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
