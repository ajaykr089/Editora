const assert = require('node:assert/strict');
const { test } = require('node:test');
const { MarkdownReader, markdownToText, parseMarkdown } = require('../dist/cjs/parser.js');

/** Blocks in short: `p`, `h2`, `*bold*`, `_italic_`, and so on. */
const run = (item) => {
  if (item.type === 'formula') return `$${item.formula}$`;
  const { bold, italic, strike, code, script } = item.marks;
  let text = item.text;
  if (code) text = `\`${text}\``;
  if (bold) text = `<b>${text}</b>`;
  if (italic) text = `<i>${text}</i>`;
  if (strike) text = `<s>${text}</s>`;
  if (script) text = `<${script}>${text}</${script}>`;
  return item.target?.link ? `[${text}](${item.target.link})` : text;
};
const short = (block) => {
  switch (block.type) {
    case 'text':
      return `${block.level ? `h${block.level} ` : ''}${block.runs.map(run).join('')}`;
    case 'list':
      return block.items.map((item) => [item.checked === undefined ? item.marker : item.checked ? '[x]' : '[ ]', ...item.blocks.map(short)]);
    case 'quote':
      return { quote: block.blocks.map(short) };
    case 'code':
      return { code: block.text, language: block.language };
    case 'image':
      return { image: block.src, alt: block.alt, link: block.link };
    case 'formula':
      return { formula: block.formula };
    case 'table':
      return Array.from({ length: block.rows }, (_, row) => block.cells.filter((cell) => cell.row === row).map((cell) => cell.blocks.map(short).join('¶')));
    default:
      return block.type;
  }
};
const read = (text, options) => parseMarkdown(text, options).map(short);
const half = (text, options) => new MarkdownReader(options).read(text, true).map(short);

test('headings, emphasis, code and strikethrough', () => {
  assert.deepEqual(read('# A\n\nB\n===\n\nsnake_case_name **b** *i* ***both*** ~~old~~ `a*b*` ~5\n\n---'), [
    'h1 A',
    'h1 B',
    'snake_case_name <b>b</b> <i>i</i> <i><b>both</b></i> <s>old</s> `a*b*` ~5',
    'rule',
  ]);
  assert.deepEqual(read('*a **b** c* **a *b***'), ['<i>a </i><i><b>b</b></i><i> c</i> <b>a </b><i><b>b</b></i>']);
  assert.deepEqual(read('5 * 3 * 2 and \\*not\\* 2*3'), ['5 * 3 * 2 and *not* 2*3']);
});

test('bold that ends in punctuation, and bold without spaces around it', () => {
  assert.deepEqual(read('**Note:**this'), ['<b>Note:</b>this']);
  assert.deepEqual(read('これは**「重要」**です'), ['これは<b>「重要」</b>です']);
});

test('links, with safe addresses only', () => {
  assert.deepEqual(read('[a **b**](https://a.co/x_(y) "t") <https://b.co> https://c.co/d. www.e.co, me@f.co'), [
    '[a ](https://a.co/x_(y))[<b>b</b>](https://a.co/x_(y)) [https://b.co](https://b.co) [https://c.co/d](https://c.co/d). [www.e.co](https://www.e.co), [me@f.co](mailto:me@f.co)',
  ]);
  assert.deepEqual(read('[x](javascript:alert(1)) [y](/z) <a href="javascript:x">w</a>'), ['x y w']);
  assert.deepEqual(read('[y](/z)', { baseUrl: 'https://a.co' }), ['[y](https://a.co/z)']);
  assert.deepEqual(read('[one][Two] and [two] and [none]\n\n[two]: https://a.co "T"'), ['[one](https://a.co) and [two](https://a.co) and [none]']);
});

test('lists: nested, loose, numbered from anywhere, and checklists', () => {
  assert.deepEqual(read('- a\n  - b\n    - c\n- d'), [[['•', 'a', [['◦', 'b', [['▪\ufe0e', 'c']]]]], ['•', 'd']]]);
  assert.deepEqual(read('3. a\n\n4. b\n\n   more\n5. c'), [[['3.', 'a'], ['4.', 'b', 'more'], ['5.', 'c']]]);
  assert.deepEqual(read('- [x] a\n- [ ] b'), [[['[x]', 'a'], ['[ ]', 'b']]]);
  // Models often move a list in by less than the standard asks for.
  assert.deepEqual(read('1. a\n  - b\n2. c'), [[['1.', 'a', [['◦', 'b']]], ['2.', 'c']]]);
  assert.deepEqual(read('1. a\n   ```sh\n   x\n\n   y\n   ```\n2. b'), [[['1.', 'a', { code: 'x\n\ny', language: 'sh' }], ['2.', 'b']]]);
  assert.deepEqual(read('text\n- a\n\nIt was\n1999. A year'), ['text', [['•', 'a']], 'It was 1999. A year']);
});

test('quotes, code and tables', () => {
  assert.deepEqual(read('> a\nb\n>\n> - c\n\nd'), [{ quote: ['a b', [['•', 'c']]] }, 'd']);
  assert.deepEqual(read('~~~\n```\n~~~\n\n    in\n\n````md\n```js\n```\n````'), [{ code: '```', language: undefined }, { code: 'in', language: undefined }, { code: '```js\n```', language: 'md' }]);
  assert.deepEqual(read('Text\n| A | B |\n|:-:|--:|\n| `x\\|y` | **2** | extra |\n| z |\n\nafter'), [
    'Text',
    [['<b>A</b>', '<b>B</b>'], ['`x|y`', '<b>2</b>'], ['z', '']],
    'after',
  ]);
  const [table] = parseMarkdown('|A|B|\n|:-:|--:|\n|1|2|');
  assert.deepEqual(table.cells.slice(2).map((cell) => cell.blocks[0].align), ['center', 'right']);
});

test('formulas, and money that is no formula', () => {
  assert.deepEqual(read('$x^2$ and \\(a_b\\), $5 or $6, $HOME and $PATH'), ['$x^2$ and $a_b$, $5 or $6, $HOME and $PATH']);
  assert.deepEqual(read('So:\n$$\na\\\\\nb\n$$\n\\[ c \\]'), ['So:', { formula: 'a\\\\\nb' }, { formula: 'c' }]);
  assert.deepEqual(read('$x$ \\(y\\)', { math: false }), ['$x$ (y)']);
});

test('pictures stand on their own, and only allowed ones load', () => {
  assert.deepEqual(read('See ![cat](https://a.co/c.png) here'), ['See', { image: 'https://a.co/c.png', alt: 'cat', link: undefined }, 'here']);
  assert.deepEqual(read('[![b](https://a.co/b.png)](https://a.co)'), [{ image: 'https://a.co/b.png', alt: 'b', link: 'https://a.co' }]);
  const allowImage = (src) => src.startsWith('https://ours.co/');
  assert.deepEqual(read('![x](https://evil.co/?q=secret)', { allowImage }), ['[x](https://evil.co/?q=secret)']);
  for (const html of ['<p><img src="https://evil.co/a.png"></p>', '<table><tr><td><img src="https://evil.co/a.png"></td></tr></table>', '<figure><img src="https://evil.co/a.png"></figure>', '<div><video src="https://evil.co/v.mp4" poster="https://evil.co/a.png"></video></div>'])
    assert.doesNotMatch(JSON.stringify(parseMarkdown(html, { allowImage })), /evil\.co\/a\.png/, html);
});

test('HTML that adds something is read, and the rest is text', () => {
  assert.deepEqual(read('H<sub>2</sub>O<br>List<String> <b>b</b> &amp; &copy; <!-- no -->'), ['H<sub>2</sub>O\nList<String> <b>b</b> & ©']);
  assert.deepEqual(read('<table><tr><td>a</td></tr></table>\n\n<script>x</script>'), [[['a']], '<script>x</script>']);
});

test('footnotes come last', () => {
  assert.deepEqual(read('a[^1] [^x] [^y]\n\n[^1]: One\n[^x]: Two\n\nb'), ['a<sup>1</sup> <sup>x</sup> [^y]', 'b', 'rule', [['1.', 'One'], ['x', 'Two']]]);
});

test('new lines, and text from the right', () => {
  assert.deepEqual(read('a\nb  \nc\\\nd'), ['a b\nc\nd']);
  assert.deepEqual(read('a\nb', { breaks: true }), ['a\nb']);
  assert.equal(parseMarkdown('- **مرحبا** a')[0].dir, 'rtl');
});

test('half-written marks do not show', () => {
  const cases = {
    'a **bo': ['a <b>bo</b>'],
    'a **bold*': ['a <b>bold</b>'],
    'a *': ['a'],
    'a `co': ['a `co`'],
    'see [the do': ['see the do'],
    'see [the docs](https://exa': ['see the docs'],
    'x ![a cat](https://a.c': ['x'],
    'x !': ['x'],
    'a ~~ol': ['a <s>ol</s>'],
    'go to https://exa': ['go to https://exa'],
    'a &nb': ['a'],
    'a <b': ['a'],
    'a \\(x + ': ['a'],
    'a\n\n#': ['a'],
    'a\n-': ['a'],
    'a\n--': ['a'],
    '- a\n- [': [[['•', 'a']]],
    '1. a\n2': [[['1.', 'a']]],
    '1. a\n\n2.': [[['1.', 'a']]],
    'a\n\n``': ['a'],
    'a\n\n```j': ['a'],
    '```js\nx\n``': [{ code: 'x', language: 'js' }],
    'a\n\n$$\nx +': ['a'],
    'a\n\n| A | B': ['a'],
    'a\n\n| A | B |\n': ['a'],
    '| A | B |\n|--': [[['<b>A</b>', '<b>B</b>']]],
    '| A | B |\n|--|--|\n| **x': [[['<b>A</b>', '<b>B</b>'], ['<b>x</b>', '']]],
    'a\n\n[^1]: no': ['a'],
  };
  for (const [text, shown] of Object.entries(cases)) assert.deepEqual(half(text), shown, JSON.stringify(text));
});

test('text that grew is the same as text read at once, and finished blocks stay the same objects', () => {
  const text = '# T\n\n[a][x] **b**\n\n1. x\n\n   y\n\n2. z\n\n<!--\n\nno\n\n-->\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```js\na\n\n- b\n```\n\n$$\nx\n$$\n\n> q\n\n[x]: https://a.co\n\nend[^1]\r\n\r\n[^1]: n\n\n    more\n\nlast';
  for (const step of [1, 2, 3, 7, 20]) {
    const reader = new MarkdownReader();
    for (let end = 0; end < text.length; end += step) reader.read(text.slice(0, end), true);
    assert.deepEqual(reader.read(text), parseMarkdown(text), `in steps of ${step}`);
  }
  const reader = new MarkdownReader();
  const before = reader.read('# A\n\nb\n\nc', true);
  const after = reader.read('# A\n\nb\n\nc and d', true);
  assert.equal(after[0], before[0]);
  assert.notEqual(after[2], before[2]);
  assert.deepEqual(reader.read('Other', true).map(short), ['Other']);
});

test('text for a preview', () => {
  assert.equal(markdownToText('## Hi **you**\n\n- a\n- [b](https://a.co)'), 'Hi you\n• a\n• b');
  assert.equal(markdownToText('one two three', { maxLength: 9 }), 'one two…');
  assert.deepEqual([markdownToText(null), markdownToText('')], ['', '']);
});

test('hostile text is read quickly', () => {
  const many = (text, count = 8000) => text.repeat(count);
  const texts = [many('*a **b '), many('*a *b* '), many('['), many('[a]('), many('![a'), many('`a``b```'), many('>'), many('- '), many('$a '), many('&a'), many('<a '), many('<!--'), many('a|b\n'), many('a@'), `https://a.co/${many(')')}`, many('$$\n'), many('\\[a\n'), `${many(' ')}a`, `a${many(' \n')}`, many('_a'), many('a\n'), many('<b>'), many('[a][b]')];
  const start = process.cpuUsage().user;
  for (const text of texts) for (const streaming of [false, true]) new MarkdownReader().read(text, streaming);
  assert.ok((process.cpuUsage().user - start) / 1000 < 15000);
});
