import { convert, read, write, type Doc, type Format } from '../index';
import { declarations, parseColor, parseFont, parseSize } from '../css';

const styled: Doc = {
  type: 'doc',
  children: [
    { type: 'heading', level: 2, align: 'center', children: [{ type: 'text', text: 'Title' }] },
    {
      type: 'paragraph',
      align: 'right',
      children: [
        { type: 'text', text: 'red', marks: ['bold'], style: { color: '#c00000', size: 15 } },
        { type: 'text', text: ' plain ' },
        { type: 'text', text: 'shaded', style: { background: '#eeeeff', font: 'Georgia' } },
      ],
    },
  ],
};

describe('CSS values', () => {
  it('reads colours as #rrggbb', () => {
    expect(['#F00', 'rgb(255, 0, 0)', 'rgb(100% 0% 0%)', 'hsl(0, 100%, 50%)', 'Red', '#ff0000ff'].map(parseColor)).toEqual(Array(6).fill('#ff0000'));
    expect(parseColor('rgba(0, 0, 0, 0.5)')).toBe('#808080');
    for (const none of ['transparent', 'inherit', 'var(--x)', 'rgba(0,0,0,0)', '', undefined, 'url(x)']) expect(parseColor(none)).toBeUndefined();
  });

  it('reads sizes in points, and only fixed ones', () => {
    expect(['16px', '12pt', '1in', '1rem', 16].map(parseSize)).toEqual([12, 12, 72, 12, 12]);
    for (const none of ['1.2em', '120%', 'large', '0', undefined]) expect(parseSize(none)).toBeUndefined();
  });

  it('reads the first real font', () => {
    expect(parseFont('"Times New Roman", serif')).toBe('Times New Roman');
    for (const none of ['inherit', 'sans-serif', '-apple-system, Arial', undefined]) expect(parseFont(none)).toBeUndefined();
  });

  it('does not split a declaration inside quotes or brackets', () => {
    expect(declarations("background: url(data:image/png;base64,AA); font-family: 'a;b'; color: red !important")).toEqual({ background: 'url(data:image/png;base64,AA)', 'font-family': "'a;b'", color: 'red' });
  });
});

describe('text styles and alignment', () => {
  it.each(['html', 'lexical', 'slate'] as Format[])('keeps them through %s', (format) => {
    const { output, warnings } = convert(styled, { from: 'ast', to: format });
    expect(read(output, format)).toEqual(styled);
    expect(warnings).toEqual([]);
  });

  it('writes Tiptap text styles only when asked, because Tiptap rejects marks it does not know', () => {
    const plain = convert(styled, { from: 'ast', to: 'tiptap' });
    expect(JSON.stringify(plain.output)).not.toContain('textStyle');
    expect(plain.warnings).toEqual([expect.stringContaining('textStyle: true')]);
    const full = convert(styled, { from: 'ast', to: 'tiptap', tiptap: { textStyle: true } });
    expect(full.warnings).toEqual([]);
    expect(read(full.output, 'tiptap')).toEqual(styled);
  });

  it.each(['markdown', 'portable-text', 'editorjs'] as Format[])('says when %s cannot hold them', (format) => {
    const { warnings } = convert(styled, { from: 'ast', to: format });
    expect(warnings).toContain('Text colours, sizes and fonts were not kept');
    expect(warnings).toContain('Alignment was not kept');
  });

  it('reads styles set on a parent, and the old <font> tag', () => {
    expect(read('<div style="color: blue"><p>a <span style="color: red">b</span></p></div><p><font color="#00ff00" face="Arial">c</font></p>', 'html').children).toEqual([
      { type: 'paragraph', children: [{ type: 'text', text: 'a ', style: { color: '#0000ff' } }, { type: 'text', text: 'b', style: { color: '#ff0000' } }] },
      { type: 'paragraph', children: [{ type: 'text', text: 'c', style: { color: '#00ff00', font: 'Arial' } }] },
    ]);
  });

  it('cannot be used to add CSS or HTML of its own', () => {
    const html = write({ type: 'doc', children: [{ type: 'paragraph', children: [{ type: 'text', text: 'x', style: { font: `a'; background: url(//evil.test)"><img src=x onerror=alert(1)>` } }] }] }, 'html') as string;
    expect(html).not.toContain('<img');
    const template = declarations(/style="([^"]*)"/.exec(html)![1]);
    expect(Object.keys(template)).toEqual(['font-family']);
  });
});

describe('images and tables', () => {
  it('keeps an image\'s size, side and link in HTML', () => {
    const doc: Doc = { type: 'doc', children: [{ type: 'image', src: 'https://example.com/a.png', alt: 'A', width: 200, height: 100, align: 'center', link: { href: 'https://example.com/' } }, { type: 'image', src: 'b.png', alt: 'B', width: '50%' }] };
    expect(read(write(doc, 'html'), 'html')).toEqual(doc);
    expect(convert(doc, { from: 'ast', to: 'markdown' }).warnings).toEqual(['Links on images were not kept', 'Alignment was not kept', 'Image sizes were not kept']);
  });

  it('writes column widths on the first row, where editors keep them', () => {
    const cell = (text: string, extra = {}) => ({ children: [{ type: 'paragraph' as const, children: [{ type: 'text' as const, text }] }], ...extra });
    const doc: Doc = { type: 'doc', children: [{ type: 'table', widths: [120, 300], rows: [{ cells: [cell('a'), cell('b', { background: '#ddeeff' })] }, { cells: [cell('c'), cell('d')] }] }] };
    const html = write(doc, 'html') as string;
    expect(html).toBe('<table><tbody><tr><td style="width: 120px">a</td><td style="width: 300px; background-color: #ddeeff">b</td></tr><tr><td>c</td><td>d</td></tr></tbody></table>');
    expect(read(html, 'html')).toEqual(doc);
  });

  it('uses <colgroup> when the first row has merged cells', () => {
    const html = '<table><colgroup><col style="width: 120px"><col style="width: 300px"></colgroup><tbody><tr><td colspan="2">a</td></tr><tr><td>c</td><td>d</td></tr></tbody></table>';
    expect(write(read(html, 'html'), 'html')).toBe(html);
  });
});

describe('comments', () => {
  const html = '<p>See <span id="a1" class="rte-comment-anchor" data-comment-id="c1">this <strong>bold</strong> <a href="https://example.com/">link</a></span>.</p>';

  it('keeps the marks of Editora\'s comments plugin in HTML', () => {
    const doc = read(html, 'html');
    expect(doc.children[0]).toMatchObject({ children: [{ text: 'See ' }, { text: 'this ', comments: [{ id: 'c1', anchor: 'a1' }] }, { text: 'bold' }, { text: ' ' }, { text: 'link', link: { href: 'https://example.com/' } }, { text: '.' }] });
    expect(write(doc, 'html')).toBe(html);
  });

  it('gives an id to the first mark only when a comment runs over paragraphs', () => {
    const text = (value: string) => ({ type: 'paragraph' as const, children: [{ type: 'text' as const, text: value, comments: [{ id: 'c1' }] }] });
    expect(write({ type: 'doc', children: [text('a'), text('b')] }, 'html')).toBe('<p><span id="c1-anchor" class="rte-comment-anchor" data-comment-id="c1">a</span></p><p><span class="rte-comment-anchor" data-comment-id="c1">b</span></p>');
  });

  it('says when a format has no place for them', () => {
    expect(convert(html, { from: 'html', to: 'markdown' }).warnings).toEqual(['The marks that show which text a comment is about were not kept']);
  });
});
