import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { convert, read, type Block, type Inline } from '../index';

/** Inlines as text, with _{} and ^{} for subscripts and superscripts and * around italics. */
const show = (inlines: Inline[]) =>
  inlines
    .map((node) => {
      if (node.type !== 'text') return `[${node.type}]`;
      const value = node.marks?.includes('italic') ? `*${node.text}*` : node.text;
      return node.marks?.includes('superscript') ? `^{${value}}` : node.marks?.includes('subscript') ? `_{${value}}` : value;
    })
    .join('');
const blocks = (html: string): Block[] => read(html, 'html').children;
const line = (html: string) => show((blocks(html)[0] as { children: Inline[] }).children);
const tex = (formula: string, displayMode = false) => katex.renderToString(formula, { displayMode, throwOnError: false });

describe('formulas', () => {
  it('writes a KaTeX formula once, as Editora has it in the page', () => {
    const html = `<p>So <span class="math-formula" data-math-formula="E=mc^2" data-math-format="latex">${tex('E=mc^2')}</span> holds.</p>`;
    expect(line(html)).toBe('So *E* = *mc*^{2} holds.');
    expect(convert(html, { from: 'html', to: 'markdown' }).output).not.toContain('mc^2');
  });

  it.each([
    ['a-b', '*a* − *b*'],
    ['-x + (-1)', '−*x* + (−1)'],
    ['x_i^2', '*x*_{*i*}^{2}'],
    ['x^{2^n}', '*x*^{2^}^{*n*}'],
    ['\\frac{a}{b}', '*a*/*b*'],
    ['\\frac{a+b}{2c}', '(*a* + *b*)/(2*c*)'],
    ['\\sqrt{x}', '√*x*'],
    ['\\sqrt[3]{x+1}', '^{3}√(*x* + 1)'],
    ['\\hat{x}', '*x̂*'],
    ['\\sum_{i=1}^{n} i', '∑_{*i*}_{ = 1}^{*n*}*i*'],
    ['\\alpha \\le \\beta', '*α* ≤ *β*'],
    ['\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', '(*a*, *b*; *c*, *d*)'],
    ['f(x, y)', '*f*(*x*, *y*)'],
    ['\\sin x', 'sin *x*'],
  ])('%s', (formula, expected) => {
    expect(line(`<p>${tex(formula)}</p>`)).toBe(expected);
  });

  it('centres a formula on its own line, and reads plain MathML', () => {
    expect(blocks(`<div class="math-block" data-math-formula="a">${tex('a', true)}</div>`)[0]).toMatchObject({ type: 'paragraph', align: 'center' });
    expect(line('<p><math><msup><mi>x</mi><mn>2</mn></msup></math></p>')).toBe('*x*^{2}');
  });

  it('says when a formula loses its two-dimensional form', () => {
    const warnings = (formula: string) => convert(`<p>${tex(formula)}</p>`, { from: 'html', to: 'tiptap' }).warnings;
    expect(warnings('\\frac{a}{b}')).toEqual(['Fractions, roots and matrices in formulas were written on one line']);
    expect(warnings('x^2')).toEqual([]);
  });
});

describe('footnotes, collapsibles, captions and drawings', () => {
  it('reads a drawing in the page as an image, unless it is decoration', () => {
    const [drawing] = blocks('<svg viewBox="0 0 10 10" onload="x()"><title>A dot</title><script>x()</script><linearGradient id="g"/><path d="M0 0"/></svg>');
    expect(drawing).toMatchObject({ type: 'image', alt: 'A dot' });
    const svg = decodeURIComponent((drawing as { src: string }).src);
    expect(svg).toBe('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10"><title>A dot</title><linearGradient id="g"></linearGradient><path d="M0 0"></path></svg>');
    const label = blocks('<p>a <svg><filter><feMorphology/><feTurbulence stitchTiles="stitch"/></filter><foreignObject><div><table><tr><td>x</td></tr></table></p><p>y</p><textarea>R&amp;D</textarea></div></foreignObject></svg> b</p>');
    expect(label).toHaveLength(1);
    expect(label).toMatchObject([{ children: [{ text: 'a ' }, { type: 'image' }, { text: ' b' }] }]);
    expect(decodeURIComponent(JSON.stringify(label))).toContain('<feMorphology></feMorphology><feTurbulence stitchTiles=');
    const inside = decodeURIComponent((label[0] as { children: Array<{ src: string }> }).children[1].src);
    expect(inside).toContain('<foreignObject><div xmlns="http://www.w3.org/1999/xhtml"><table><tr><td>x</td></tr></table><p></p><p>y</p><textarea>R&amp;D</textarea></div></foreignObject>');
    expect(blocks('<p>a <svg aria-label="b"><path/></svg></p>')).toMatchObject([{ children: [{ text: 'a ' }, { type: 'image', alt: 'b' }] }]);
    expect(blocks('<p>a <svg aria-hidden="true"><path/></svg></p>')).toMatchObject([{ children: [{ text: 'a' }] }]);
  });

  it('links a footnote number to its note and leaves out the way back', () => {
    const [text, notes] = blocks(
      '<p>Text<sup class="rte-footnote-ref" id="ref-fn-1" data-footnote-id="fn-1">1</sup></p><section class="rte-footnotes" data-type="footnotes"><ol><li id="fn-1" class="rte-footnote-item"><div class="rte-footnote-content">The note</div><a class="rte-footnote-backref" href="#ref-fn-1">↩</a></li></ol></section>',
    );
    expect(text).toMatchObject({ children: [{ text: 'Text' }, { text: '1', marks: ['superscript'], link: { href: '#fn-1' } }] });
    expect(notes).toMatchObject({ type: 'list', items: [{ children: [{ type: 'paragraph', id: 'fn-1', children: [{ text: 'The note' }] }] }] });
    expect((notes as { items: Array<{ children: Block[] }> }).items[0].children).toHaveLength(1);
  });

  it('keeps the summary of a collapsible apart from what it opens', () => {
    expect(blocks('<details><summary>More</summary><p>Body</p></details>')).toMatchObject([
      { type: 'paragraph', children: [{ text: 'More', marks: ['bold'] }] },
      { type: 'paragraph', children: [{ text: 'Body' }] },
    ]);
  });

  it('writes a table caption above its table', () => {
    expect(blocks('<table><caption>Sales</caption><tr><td>1</td></tr></table>')).toMatchObject([{ type: 'paragraph', align: 'center', children: [{ text: 'Sales' }] }, { type: 'table' }]);
  });
});

describe('layout of paragraphs and lists', () => {
  const back = (html: string) => convert<string>(html, { from: 'html', to: 'html' }).output;

  it('reads indents, first lines and line heights, through the elements around a paragraph', () => {
    expect(blocks('<p style="padding-left: 40px">a</p>')).toMatchObject([{ indent: 30 }]);
    expect(blocks('<p dir="rtl" style="padding-right: 40px">a</p>')).toMatchObject([{ indent: 30 }]);
    expect(blocks('<div style="margin-left: 10px; line-height: 150%"><h2 style="padding-left: 10px; text-indent: -10px">a</h2>b</div>')).toMatchObject([
      { type: 'heading', indent: 15, firstLine: -7.5, lineHeight: 1.5 },
      { type: 'paragraph', indent: 7.5, lineHeight: 1.5 },
    ]);
    expect(blocks('<p style="margin-left: auto; line-height: 20px">a</p>')).toEqual([{ type: 'paragraph', children: [{ type: 'text', text: 'a' }] }]);
    expect(blocks('<ul style="padding-left: 40px"><li style="margin-left: 9px">a</li></ul>')).toMatchObject([{ items: [{ children: [{ children: [{ text: 'a' }] }] }] }]);
    expect(JSON.stringify(blocks('<ul style="padding-left: 40px"><li>a</li></ul>'))).not.toContain('indent');
  });

  it('writes them back', () => {
    for (const html of [
      '<p style="padding-left: 40px; text-indent: 20px; line-height: 1.5">a</p>',
      '<ol style="list-style-type: lower-roman"><li>a</li></ol>',
      '<div class="rte-toc" data-type="toc"><ul><li><a href="#a">A</a><ul><li><a href="#b">B</a></li></ul></li></ul></div>',
      '<section class="rte-footnotes" data-type="footnotes"><ol><li id="fn-1"><p>Note</p></li></ol></section>',
      '<p>So <math xmlns="http://www.w3.org/1998/Math/MathML"><mfrac><mi>a</mi><mi>b</mi></mfrac></math>.</p>',
    ]) {
      expect(back(back(html))).toBe(back(html));
      if (!html.includes('toc')) expect(back(html)).toBe(html);
    }
  });

  it('reads letters and roman numerals', () => {
    expect(blocks('<ol type="a"><li>x</li></ol>')).toMatchObject([{ numbering: 'lower-alpha' }]);
    expect(blocks('<ol type="I"><li>x</li></ol>')).toMatchObject([{ numbering: 'upper-roman' }]);
    expect(blocks('<ol style="list-style-type: upper-latin"><li>x</li></ol>')).toMatchObject([{ numbering: 'upper-alpha' }]);
  });

  it('keeps two equal formulas next to each other apart', () => {
    const [node] = blocks(`<p>${tex('x')}${tex('x')}</p>`) as Array<{ children: Array<{ formula: { key: number } }> }>;
    expect(node.children.map((one) => one.formula.key)).toEqual([1, 2]);
  });

  it('says what other formats lose', () => {
    expect(convert('<p style="padding-left: 40px">a</p><ol type="a"><li>b</li></ol>', { from: 'html', to: 'markdown' }).warnings).toEqual([
      'Indents and line heights were not kept',
      'Lists with letters or roman numerals were numbered',
    ]);
  });
});
