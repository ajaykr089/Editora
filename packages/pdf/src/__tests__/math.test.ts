import { FontSet } from '../fonts.js';
import { writePdf } from '../index.js';
import { describeFormula, layoutFormula, type MathBox } from '../math.js';
import { StructElem } from '../structure.js';
import { parseXml, textOf } from '../xml.js';
import { parsePdf } from './parse.js';

const math = (inner: string, display = false) => `<math xmlns="http://www.w3.org/1998/Math/MathML"${display ? ' display="block"' : ''}>${inner}</math>`;
const FRACTION = '<mfrac><mrow><mi>a</mi><mo>+</mo><mi>b</mi></mrow><mn>2</mn></mfrac>';
const style = { size: 10, color: [0, 0, 0] as [number, number, number], owner: new StructElem('Formula', null) };
const box = (inner: string, display = false, room = 400): MathBox[] => layoutFormula(math(inner, display), new FontSet(), style, room)!;

async function write(mathml: string) {
  const result = await writePdf({ type: 'doc', children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Before ' }, { type: 'text', text: 'fallback', formula: { mathml, key: 1 } }, { type: 'text', text: ' more', formula: { mathml, key: 1 } }, { type: 'text', text: ' after' }] }] }, { compress: false });
  return { ...result, pdf: parsePdf(result.data) };
}

describe('formulas', () => {
  it('are drawn once, tagged, and described', async () => {
    const { pdf, warnings } = await write(math(FRACTION));
    expect(warnings).toEqual([]);
    expect(pdf.pages[0].text).not.toContain('fallback');
    expect(pdf.pages[0].text).toContain('Before');
    expect(pdf.pages[0].text).toContain('after');
    expect(pdf.text).toContain('/S /Formula');
    const alt = Buffer.from('(a + b)/2', 'utf16le').swap16().toString('hex').toUpperCase();
    expect(pdf.text.includes(alt) || pdf.text.includes('/Alt (\\(a + b\\)/2)')).toBe(true);
    expect(pdf.text).toContain('/BaseFont /Times-Italic');
  });

  it('fall back to their text when they cannot be read', async () => {
    const { pdf } = await write('<p>not a formula</p>');
    expect(pdf.pages[0].text).toContain('fallback more');
  });

  it('reach above and below the line, more on a line of their own', () => {
    const [letter] = box('<mi>x</mi>');
    const [inline] = box(FRACTION);
    const [display] = box(FRACTION, true);
    expect(inline.height).toBeGreaterThan(letter.height);
    expect(inline.depth).toBeGreaterThan(letter.depth);
    expect(display.height + display.depth).toBeGreaterThan(inline.height + inline.depth);
  });

  it('keep what is under a root or in brackets inside them', () => {
    const [inner] = box(FRACTION, true);
    for (const outer of [`<msqrt>${FRACTION}</msqrt>`, `<mfrac><msqrt>${FRACTION}</msqrt><mn>1</mn></mfrac>`, `<mrow><mo>(</mo>${FRACTION}<mo>)</mo></mrow>`]) {
      const [drawn] = box(outer, true);
      expect(drawn.width).toBeGreaterThan(inner.width * 0.75);
      expect(drawn.height + drawn.depth).toBeGreaterThan((inner.height + inner.depth) * 0.95);
    }
  });

  it('put limits above and below on their own line, beside in text', () => {
    const sum = '<munderover><mo>∑</mo><mrow><mi>i</mi><mo>=</mo><mn>1</mn></mrow><mi>n</mi></munderover>';
    expect(box(sum, true)[0].height).toBeGreaterThan(box(sum)[0].height);
    expect(box(sum)[0].width).toBeGreaterThan(box('<mo>∑</mo>')[0].width * 1.5);
  });

  it('break after the signs between their parts, and shrink when they cannot', () => {
    const long = Array.from({ length: 30 }, (_, index) => `<msub><mi>a</mi><mn>${index}</mn></msub>`).join('<mo>+</mo>');
    const pieces = box(long, false, 100);
    expect(pieces).toHaveLength(30);
    for (const piece of pieces) expect(piece.width).toBeLessThanOrEqual(100);
    const matrix = `<mtable><mtr>${`<mtd><mn>1000</mn></mtd>`.repeat(12)}</mtr></mtable>`;
    expect(box(matrix)[0].width).toBeGreaterThan(200);
    expect(box(matrix, false, 200)[0].width).toBeLessThanOrEqual(200);
    // Brackets stay whole.
    expect(box(`<mrow><mo>(</mo>${long}<mo>)</mo></mrow>`, false, 300)).toHaveLength(1);
  });

  it('survive empty and unknown elements', () => {
    for (const inner of ['<mfrac></mfrac>', '<msup><mi>x</mi></msup>', '<mtable></mtable>', '<msqrt></msqrt>', '<munder></munder>', '<foo><mi>x</mi></foo>', '<mrow><mo>(</mo></mrow>', '<mover><mi>x</mi><mo>→</mo></mover>']) {
      for (const piece of box(inner)) for (const value of [piece.width, piece.height, piece.depth]) expect(Number.isFinite(value)).toBe(true);
    }
    expect(layoutFormula(math(''), new FontSet(), style, 400)).toBeUndefined();
  });

  it('read as words and signs', () => {
    expect(describeFormula(math('<mi>x</mi><mo>=</mo><msqrt><mi>y</mi></msqrt>'))).toBe('x = √y');
    expect(describeFormula(math('<msubsup><mi>x</mi><mn>1</mn><mn>2</mn></msubsup><mo>+</mo><mroot><mi>z</mi><mn>3</mn></mroot>'))).toBe('x_1^2 + root 3 of z');
    expect(describeFormula(math('<mi>sin</mi><mi>x</mi><annotation encoding="tex">\\sin x</annotation>'))).toBe('sin x');
  });
});

describe('Greek and mathematical signs in text', () => {
  it('come from the Symbol font when no other font has them', async () => {
    const { pdf, warnings } = await parse('α ≤ ∞');
    expect(warnings).toEqual([]);
    expect(pdf.text).toContain('/BaseFont /Symbol');
    expect(pdf.pages[0].text).toBe('α ≤ ∞');
  });

  async function parse(text: string) {
    const result = await writePdf({ type: 'doc', children: [{ type: 'paragraph', children: [{ type: 'text', text }] }] }, { compress: false });
    return { ...result, pdf: parsePdf(result.data) };
  }
});

describe('the XML reader', () => {
  it('reads elements, attributes, entities, comments and prefixes', () => {
    const root = parseXml('<?xml version="1.0"?><!DOCTYPE svg><!-- <no/> --><m:svg a="1 &amp; 2" b=\'x>y\'><g><t>A&#x42;&lt;</t></g><br/><![CDATA[<raw>]]></m:svg>')!;
    expect(root.tag).toBe('svg');
    expect(root.attrs).toEqual({ a: '1 & 2', b: 'x>y' });
    expect(textOf(root)).toBe('AB<<raw>');
    expect(parseXml('plain')).toBeUndefined();
  });
});
