import type { Doc, TextNode } from '../ast.js';
import { readDocx, writeDocx } from '../index.js';
import { mathAsText, mathFromWord, mathToWord } from '../math.js';
import { child, parseXml } from '../xml.js';
import { fromUtf8, unzip } from '../zip.js';

const MATH = 'xmlns="http://www.w3.org/1998/Math/MathML"';
const M = 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
/** Without how the letters look, which is the same for all. */
const word = (inner: string) => mathToWord(`<math ${MATH}>${inner}</math>`)!.replace(/<w:rPr>.*?<\/w:rPr>/g, '').replace(/ xml:space="preserve"/g, '');
const back = (inner: string) => mathFromWord(child(parseXml(`<m:oMath ${M}>${inner}</m:oMath>`), 'm:oMath')!, false).replace(/^<math[^>]*>|<\/math>$/g, '');
const r = (text: string) => `<m:r><m:t>${text}</m:t></m:r>`;
const line = (inner: string) => mathAsText(`<math>${inner}</math>`).map(({ text, marks = [] }) => (marks.includes('superscript') ? `^{${text}}` : marks.includes('subscript') ? `_{${text}}` : text)).join('').replace(/}[_^]{/g, '');
const x = '<mi>x</mi>';
const documentXml = async (doc: Doc, options = {}) => fromUtf8((await unzip((await writeDocx(doc, options)).data)).get('word/document.xml')!);
const formula = (mathml: string, key: number, text = 'x', rest: Partial<TextNode> = {}): TextNode => ({ type: 'text', text, ...rest, formula: { mathml, key } });

describe('equations for Word', () => {
  it.each([
    ['a fraction', `<mfrac>${x}<mn>2</mn></mfrac>`, `<m:f><m:num>${r('x')}</m:num><m:den>${r('2')}</m:den></m:f>`],
    ['a binomial', `<mfrac linethickness="0px">${x}${x}</mfrac>`, `<m:f><m:fPr><m:type m:val="noBar"/></m:fPr><m:num>${r('x')}</m:num><m:den>${r('x')}</m:den></m:f>`],
    ['a root', `<msqrt>${x}</msqrt>`, `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${r('x')}</m:e></m:rad>`],
    ['a cube root', `<mroot>${x}<mn>3</mn></mroot>`, `<m:rad><m:deg>${r('3')}</m:deg><m:e>${r('x')}</m:e></m:rad>`],
    ['both scripts', `<msubsup>${x}<mn>1</mn><mn>2</mn></msubsup>`, `<m:sSubSup><m:e>${r('x')}</m:e><m:sub>${r('1')}</m:sub><m:sup>${r('2')}</m:sup></m:sSubSup>`],
    ['an accent', `<mover accent="true">${x}<mo>^</mo></mover>`, `<m:acc><m:accPr><m:chr m:val="\u0302"/></m:accPr><m:e>${r('x')}</m:e></m:acc>`],
    ['an empty place', '<msup><mrow/><mn>2</mn></msup>', `<m:sSup><m:e>${r('\u200b')}</m:e><m:sup>${r('2')}</m:sup></m:sSup>`],
    ['the brace of cases', `<mrow><mo fence="true">{</mo>${x}</mrow>`, `<m:d><m:dPr><m:begChr m:val="{"/><m:endChr m:val=""/></m:dPr><m:e>${r('x')}</m:e></m:d>`],
  ])('%s', (_, mathml, expected) => {
    expect(word(mathml)).toBe(`<m:oMath>${expected}</m:oMath>`);
  });

  it('sums say what they are of, up to the next plus or equals sign', () => {
    const xml = word(`<munderover><mo>∑</mo><mi>i</mi><mi>n</mi></munderover><msup>${x}<mn>2</mn></msup><mo>=</mo><mn>9</mn>`);
    expect(xml).toMatch(/^<m:oMath><m:nary><m:naryPr><m:chr m:val="∑"\/><m:limLoc m:val="undOvr"\/><\/m:naryPr>/);
    expect(xml).toContain(`<m:e><m:sSup><m:e>${r('x')}</m:e><m:sup>${r('2')}</m:sup></m:sSup></m:e></m:nary>${r('=')}${r('9')}`);
    // A sum of sums.
    expect(word(`<mo>∑</mo><mo>∫</mo>${x}`).match(/<m:e>/g)).toHaveLength(2);
  });

  it('lines that share their equals signs are one array, tables are matrices', () => {
    const rows = '<mtr><mtd><mi>a</mi></mtd><mtd><mo>=</mo><mi>b</mi></mtd></mtr>';
    const aligned = `<mtable columnalign="right left" columnspacing="0em">${rows}</mtable>`;
    expect(word(aligned)).toBe(`<m:oMath><m:eqArr><m:e>${r('a')}${r('&amp;')}${r('=')}${r('b')}</m:e></m:eqArr></m:oMath>`);
    expect(back(`<m:eqArr><m:e>${r('a&amp;=b')}</m:e><m:e>${r('&amp;=c')}</m:e></m:eqArr>`)).toMatch(/^<mtable columnalign="right left" columnspacing="0em"><mtr><mtd><mrow><mi>a<\/mi><\/mrow><\/mtd><mtd><mrow><mo>=<\/mo><mi>b<\/mi>/);
    expect(word(`<mtable>${rows}</mtable>`)).toContain('<m:mc><m:mcPr><m:count m:val="1"/><m:mcJc m:val="center"/></m:mcPr></m:mc><m:mc>');
  });

  it('reads what Word writes', () => {
    expect(back(r('2x+10'))).toBe('<mn>2</mn><mi>x</mi><mo>+</mo><mn>10</mn>');
    expect(back(`<m:func><m:fName><m:r><m:rPr><m:sty m:val="p"/></m:rPr><m:t>sin</m:t></m:r></m:fName><m:e>${r('x')}</m:e></m:func>`)).toBe('<mrow><mi>sin</mi></mrow><mo>\u2061</mo><mrow><mi>x</mi></mrow>');
    // Integrals and round brackets are what Word means when it says nothing.
    expect(back(`<m:nary><m:sub>${r('0')}</m:sub><m:sup>${r('1')}</m:sup><m:e>${r('x')}</m:e></m:nary>`)).toMatch(/^<msubsup><mo>∫<\/mo>/);
    expect(back(`<m:d><m:e>${r('a')}</m:e><m:e>${r('b')}</m:e></m:d>`)).toBe('<mrow><mo fence="true">(</mo><mrow><mi>a</mi></mrow><mo separator="true">|</mo><mrow><mi>b</mi></mrow><mo fence="true">)</mo></mrow>');
    expect(back(`<m:r><m:rPr><m:nor/></m:rPr><m:t>if &lt; 3</m:t></m:r><w:del><m:r><m:t>gone</m:t></m:r></w:del>`)).toBe('<mtext>if &lt; 3</mtext>');
  });

  it('as a line of text', () => {
    expect(line(`${x}<mo>=</mo><mfrac><mrow><mo>−</mo><mi>b</mi><mo>+</mo><msqrt><mi>c</mi></msqrt></mrow><mn>2</mn></mfrac>`)).toBe('x = (−b + √c)/2');
    expect(line(`<munder><mi>lim</mi><mi>n</mi></munder><msup>${x}<msup><mi>n</mi><mn>2</mn></msup></msup>`)).toBe('lim_{n} x^{n^2}');
    expect(line(`<mover accent="true">${x}<mo>^</mo></mover><mtable><mtr><mtd><mn>1</mn></mtd><mtd><mn>2</mn></mtd></mtr><mtr><mtd><mn>3</mn></mtd></mtr></mtable>`)).toBe('x̂1, 2; 3');
  });

  it('writes a formula once, on its own line or in the text, and reads it back', async () => {
    const display = `<math ${MATH} display="block"><msqrt><mi>y</mi></msqrt></math>`;
    const inline = `<math ${MATH}><msup>${x}<mn>2</mn></msup></math>`;
    const doc: Doc = {
      type: 'doc',
      children: [
        { type: 'paragraph', align: 'center', children: [formula(display, 1, '√'), formula(display, 1, 'y', { marks: ['italic'] })] },
        { type: 'paragraph', children: [{ type: 'text', text: 'So ' }, formula(inline, 2, 'x', { marks: ['italic'] }), formula(inline, 2, '2', { marks: ['superscript'] }), { type: 'text', text: ' and ' }, formula(inline, 3, 'x2', { marks: ['bold'], style: { color: '#ff0000' }, link: { href: 'https://example.com/' } })] },
      ],
    };
    const xml = await documentXml(doc);
    expect(xml.match(/<m:oMathPara>/g)).toHaveLength(1);
    expect(xml.match(/<m:oMath>/g)).toHaveLength(3);
    expect(xml).not.toContain('<w:t xml:space="preserve">x');
    expect(xml).toMatch(/<w:hyperlink[^>]*><m:oMath>.*<w:b\/><w:color w:val="FF0000"\/>/);
    const { doc: read, warnings } = await readDocx((await writeDocx(doc)).data);
    expect(warnings).toEqual([]);
    const texts = read.children.flatMap((block) => (block.type === 'paragraph' ? block.children : [])).filter((node): node is TextNode => node.type === 'text');
    expect(texts.map((node) => node.text).join('')).toBe('√ySo x2 and x2');
    expect([...new Set(texts.map((node) => node.formula?.key))]).toEqual([1, undefined, 2, 3]);
    expect(texts[0].formula!.mathml).toContain('display="block"');
    expect(texts[texts.length - 1].link?.href).toBe('https://example.com/');
  });

  it('writes the text of a formula it cannot read', async () => {
    for (const broken of ['', '<math></math>', 'not a formula', '<math><mi>']) {
      const xml = await documentXml({ type: 'doc', children: [{ type: 'paragraph', children: [formula(broken, 1, 'a'), formula(broken, 1, 'b')] }] });
      expect(xml.replace(/<[^>]+>/g, '').trim()).toBe('ab');
    }
    // Every structure without its parts, in both directions.
    for (const name of ['mfrac', 'msqrt', 'mroot', 'msup', 'msub', 'msubsup', 'mover', 'munder', 'munderover', 'mmultiscripts', 'mtable', 'mfenced', 'menclose', 'mphantom', 'mstyle']) expect(word(`<${name}/>${x}`)).not.toMatch(/undefined|NaN/);
    for (const name of ['f', 'rad', 'sSup', 'sSub', 'sSubSup', 'sPre', 'nary', 'd', 'm', 'eqArr', 'acc', 'bar', 'groupChr', 'limLow', 'limUpp', 'func', 'phant', 'borderBox']) expect(back(`<m:${name}/>`)).not.toMatch(/undefined|NaN/);
  });
});
