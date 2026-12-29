import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { writePdf, type PdfOptions } from '../index.js';
import { readJpegPixels } from '../jpeg.js';
import { placed, sized, tracksOf } from '../svg-grid.js';
import { parsePdf } from './parse.js';

const katex = new Uint8Array(readFileSync(createRequire(import.meta.url).resolve('katex/dist/fonts/KaTeX_Main-Regular.ttf')));
const wrap = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50">${inner}</svg>`;
async function draw(inner: string, options: PdfOptions = {}) {
  const src = `data:image/svg+xml,${encodeURIComponent(wrap(inner))}`;
  const result = await writePdf({ type: 'doc', children: [{ type: 'paragraph', children: [{ type: 'image', src, alt: 'x' }] }] }, { compress: false, fonts: { body: { regular: katex } }, ...options });
  const pdf = parsePdf(result.data);
  expect(pdf.text).not.toMatch(/NaN|undefined|Infinity/);
  return { ...result, pdf, content: pdf.pages[0].content };
}
const picture = /\/Subtype \/Image/;
const JPEGS: Record<string, string> = {
  baseline: '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAQABgDAREAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDwSvz8/uAytd/5Yf8AAv6V/Sng1/zMP+4X/uQ/mPxq/wCZd/3F/wDcZlV/Sh/MZ1Vf5rn+nBla7/yw/wCBf0r+lPBr/mYf9wv/AHIfzH41f8y7/uL/AO4zKr+lD+Yz/9k=',
  progressive: '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wgARCAAQABgDASIAAhEBAxEB/8QAFgABAQEAAAAAAAAAAAAAAAAABAAG/8QAFQEBAQAAAAAAAAAAAAAAAAAABwP/2gAMAwEAAhADEAAAAcCVRapJKm8K/8QAFhABAQEAAAAAAAAAAAAAAAAAAxAA/9oACAEBAAEFAs9ef//EABoRAAAHAAAAAAAAAAAAAAAAAAEDBhA1grL/2gAIAQMBAT8BUsUdXQN//8QAGhEAAAcAAAAAAAAAAAAAAAAAAQMGEDWBsv/aAAgBAgEBPwFOShV5Fv/EABYQAQEBAAAAAAAAAAAAAAAAAAEQAP/aAAgBAQAGPwLFJ//EABYQAQEBAAAAAAAAAAAAAAAAABDBAP/aAAgBAQABPyHVan//2gAMAwEAAgADAAAAEKPP/8QAFBEBAAAAAAAAAAAAAAAAAAAAEP/aAAgBAwEBPxAx/8QAFBEBAAAAAAAAAAAAAAAAAAAAEP/aAAgBAgEBPxA9/8QAFxAAAwEAAAAAAAAAAAAAAAAAEIHwAP/aAAgBAQABPxDWRsh//9k=',
  restarts: '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAQABgDASEAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/90ABAAB/9oADAMBAAIRAxEAPwDwSsrXf+WH/Av6V1eHH/JU4T/t/wD9NzP6S8S/+SUxn/cP/wBOQP/Q+WqK/ug/Jz//0fBKytd/5Yf8C/pXV4cf8lThP+3/AP03M/pLxL/5JTGf9w//AE5A/9L5aor+6D8nP//Z',
  grey: '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/wAALCAAQABgBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/APBKytd/5Yf8C/pWVXVVla7/AMsP+Bf0rKr/2Q==',
  CMYK: '/9j/7gAOQWRvYmUAZAAAAAAA/9sAQwADAgIDAgIDAwMDBAMDBAUIBQUEBAUKBwcGCAwKDAwLCgsLDQ4SEA0OEQ4LCxAWEBETFBUVFQwPFxgWFBgSFBUU/8AAFAgAEAAYBEMRAE0RAFkRAEsRAP/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/aAA4EQwBNAFkASwAAPwD7Ar8+q+FK/VOvg/8A4Kjf80z/AO4n/wC2ldR4J/5ff+Af+zV94f8ABLn/AJqZ/wBwz/27or4PrqK+8KK/eCvL6/B+ivg//gqN/wA0z/7if/tpXUeCf+X3/gH/ALNX3h/wS5/5qZ/3DP8A27or4PrqK+8KK//Z',
};
const bytes = (name: string) => Uint8Array.from(Buffer.from(JPEGS[name], 'base64'));

describe('SVG filters that need pixels', () => {
  const shape = '<rect x="5" y="5" width="40" height="30" fill="red"/><text x="50" y="30" font-size="20">Word</text>';
  const filtered = (steps: string, inner = shape, options?: PdfOptions) => draw(`<filter id="f">${steps}</filter><g filter="url(#f)">${inner}</g>`, options);

  it('light a drawing, push it around by itself, and mix its colours with its opacity', async () => {
    for (const steps of [
      '<feGaussianBlur in="SourceAlpha" stdDeviation="1"/><feDiffuseLighting surfaceScale="3"><feDistantLight azimuth="45" elevation="50"/></feDiffuseLighting>',
      '<feSpecularLighting specularExponent="9"><fePointLight x="9" y="9" z="20"/></feSpecularLighting><feComposite in2="SourceAlpha" operator="in"/>',
      '<feDisplacementMap in2="SourceGraphic" scale="9" xChannelSelector="R" yChannelSelector="A"/>',
      '<feGaussianBlur stdDeviation="3"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 18 -7"/>',
      '<feComponentTransfer><feFuncR type="gamma" exponent="2"/></feComponentTransfer>',
      '<feConvolveMatrix order="3" kernelMatrix="0 -1 0 -1 5 -1 0 -1 0"/>',
      '<feFlood width="5" height="5" x="0" y="0" flood-color="red"/><feTile/>',
      '<feFlood flood-color="blue"/><feBlend in2="SourceGraphic" mode="color"/>',
      '<feComposite in2="SourceAlpha" operator="arithmetic" k1=".5" k2=".25" k4=".1"/>',
    ]) {
      const { warnings, pdf } = await filtered(steps);
      expect(warnings, steps).toEqual([]);
      expect(pdf.text, steps).toMatch(picture);
      // The words are there too, where nobody sees them, to be found and copied.
      expect(pdf.text, steps).toContain('0 0 0 0 re W n');
    }
  });

  it('stay vectors where they can', async () => {
    for (const steps of ['<feGaussianBlur stdDeviation="1"/>', '<feOffset dx="2"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>', '<feColorMatrix type="saturate" values="0"/>', '<feDropShadow/>', '<feBlend in2="SourceAlpha" mode="multiply"/>', '<feImage href="#s"/>']) {
      const { warnings, pdf } = await filtered(steps, `<rect id="s" width="9" height="9" fill="red"/>`);
      expect(warnings, steps).toEqual([]);
      expect(pdf.text, steps).not.toMatch(picture);
    }
  });

  it('keep to the part of the drawing a step is for', async () => {
    const { content, pdf } = await filtered('<feFlood x="10" y="12" width="20" height="8" flood-color="#00ff00"/>', '<rect width="50" height="40"/>');
    expect(content + pdf.text).toContain('10 12 20 8 re W n');
  });

  it('change pictures of every kind', async () => {
    for (const name of Object.keys(JPEGS)) {
      const { warnings, pdf } = await draw(`<image href="data:image/jpeg;base64,${JPEGS[name]}" width="24" height="16" style="filter:sepia(1)"/>`);
      expect(warnings, name).toEqual([]);
      expect(pdf.text).toMatch(picture);
    }
    const cut = await draw(`<image href="data:image/jpeg;base64,${JPEGS.baseline.slice(0, 700)}" width="24" height="16" style="filter:sepia(1)"/>`);
    expect(cut.data.length).toBeGreaterThan(500);
  });

  it('come out the same every time', async () => {
    const steps = '<feTurbulence baseFrequency=".1" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="9" xChannelSelector="R" yChannelSelector="G"/>';
    const [one, two] = [await filtered(steps, shape, { compress: 'stable' }), await filtered(steps, shape, { compress: 'stable' })];
    expect(Buffer.compare(one.data, two.data)).toBe(0);
  });
});

describe('drawings that load in another order', () => {
  it('give the same file', async () => {
    const one = (word: string) => wrap(`<filter id="f"><feDiffuseLighting><feDistantLight elevation="50"/></feDiffuseLighting></filter><g filter="url(#f)"><text y="30" font-size="20">${word}</text></g>`);
    const make = (late: string) =>
      writePdf(
        { type: 'doc', children: ['xyz', 'abc'].map((word) => ({ type: 'paragraph' as const, children: [{ type: 'image' as const, src: word, alt: word }] })) },
        { compress: 'stable', fonts: { body: { regular: katex } }, loadImage: async (src) => {
          if (src === late) await new Promise((done) => setTimeout(done, 60));
          return new TextEncoder().encode(one(src));
        } },
      );
    expect(Buffer.compare((await make('xyz')).data, (await make('abc')).data)).toBe(0);
  });
});

describe('JPEG pixels', () => {
  it('are read from every kind of file', () => {
    for (const name of Object.keys(JPEGS)) {
      const { width, height, data } = readJpegPixels(bytes(name), () => undefined);
      expect([width, height], name).toEqual([24, 16]);
      const at = (x: number) => Array.from(data.subarray((8 * 24 + x) * 4, (8 * 24 + x) * 4 + 3));
      const near = (a: number[], b: number[]) => a.forEach((value, index) => expect(Math.abs(value - b[index]), `${name} ${a}`).toBeLessThan(12));
      near(at(3), name === 'grey' ? [82, 82, 82] : [200, 30, 40]);
      near(at(20), name === 'grey' ? [66, 66, 66] : [20, 60, 220]);
    }
  });

  it('are refused when too many or damaged', () => {
    expect(() => readJpegPixels(bytes('baseline'), () => { throw new Error('too large'); })).toThrow('too large');
    for (let end = 2; end < 600; end += 37) {
      try {
        readJpegPixels(bytes('progressive').subarray(0, end), () => undefined);
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
      }
    }
  });
});

describe('CSS grids', () => {
  const widths = (template: string, room: number, needs: Array<[number, number]> = [], gap = 0) =>
    sized(tracksOf(template, room, 16, gap, needs.length).tracks, needs.map(([least, most], at) => ({ at, span: 1, least, most })), room, gap, true).map((value) => Math.round(value));

  it('share out the room', () => {
    expect(widths('60px 1fr 2fr', 360)).toEqual([60, 100, 200]);
    expect(widths('25% auto', 200, [[10, 20], [10, 20]])).toEqual([50, 150]);
    expect(widths('repeat(2, minmax(20px, 1fr)) 40px', 120, [], 10)).toEqual([30, 30, 40]);
    expect(widths('1fr 1fr', 100, [[80, 90], [5, 5]])).toEqual([80, 20]);
    expect(widths('minmax(0, 1fr) min-content', 100, [[80, 90], [30, 60]])).toEqual([70, 30]);
    expect(tracksOf('repeat(auto-fill, minmax(50px, 1fr))', 185, 16, 6).tracks).toHaveLength(3);
    expect(tracksOf('repeat(auto-fit, minmax(50px, 1fr))', 185, 16, 6, 2).tracks).toHaveLength(2);
    expect(tracksOf('repeat(1e9, 1px)', 100, 16, 0).tracks.length).toBeLessThan(1000);
  });

  it('find a place for everything', () => {
    const spots = (styles: Array<Record<string, string>>, flow = '') => placed(styles, [3, 0], [new Map(), new Map()], flow).spots.map(({ column, row }) => `${column},${row}`);
    expect(spots([{}, { 'grid-column': 'span 3' }, {}])).toEqual(['0,0', '0,1', '0,2']);
    expect(spots([{}, { 'grid-column': 'span 3' }, {}], 'dense')).toEqual(['0,0', '0,1', '1,0']);
    expect(spots([{ 'grid-column': '-2', 'grid-row': '1' }, {}, {}, {}])).toEqual(['2,0', '0,0', '1,0', '0,1']);
  });

  const text = async (html: string) => {
    const { pdf, warnings, content } = await draw(`<foreignObject width="100" height="50"><div style="font-size:5px">${html}</div></foreignObject>`);
    expect(warnings).toEqual([]);
    return { text: pdf.pages[0].text.replace(/\s+/g, ' ').trim(), content };
  };

  it('are laid out, with flex boxes, floats and boxes in a place of their own', async () => {
    expect((await text('<div style="display:grid;grid-template-columns:1fr 1fr"><div style="background:#00ff00">A</div><div>B</div></div>')).content).toMatch(/0 1 0 rg 0 0 50 [\d.]+ re f/);
    expect((await text('<div style="display:flex;height:20px"><div style="flex:1;background:#00ff00">A</div><div style="flex:1">B</div></div>')).content).toContain('0 1 0 rg 0 0 50 20 re f');
    expect((await text('<div style="position:relative;height:40px">in<div style="position:absolute;right:0;bottom:0;width:10px;height:8px;background:#00ff00"></div></div>')).content).toMatch(/1 0 0 1 90 32 cm\n0? ?q? ?q 0 1 0 rg|1 0 0 1 90 32 cm/);
    expect((await text('<div style="float:left;width:50px">side</div>text beside it that wraps around')).text).toBe('side text beside it that wraps around');
    expect((await text('<details><summary>Shown</summary>not this</details><p hidden="">nor this</p><script>nor this</script>')).text).toBe('Shown');
  });

  it('have drawings and films in them', async () => {
    const poster = `data:image/jpeg;base64,${JPEGS.baseline}`;
    expect((await draw(`<foreignObject width="100" height="50"><video poster="${poster}" width="40"></video><video width="20" height="10"></video></foreignObject>`)).pdf.text).toMatch(picture);
    expect((await text('<svg viewBox="0 0 10 10" width="20" height="20"><rect width="10" height="10" fill="#00ff00"/></svg>')).content).toContain('0 1 0 rg 0 0 m 10 0 l');
  });
});
