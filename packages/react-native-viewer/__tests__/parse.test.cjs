// The reader, on its own: the package's `text` entry, which must not need React Native.
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { test } = require('node:test');
const { parseContent, toPlainText } = require(join(__dirname, '..', 'text'));

const runs = (html, options) => parseContent(html, options).flatMap((block) => block.runs ?? []);
const text = (block) => block.runs.map((run) => run.text).join('');

test('nothing gives nothing', () => {
  for (const html of [undefined, null, '', '   \n ', '<p></p>', '<!-- a -->']) assert.deepEqual(parseContent(html), []);
});

test('white space is joined as in a browser, and an empty line is kept', () => {
  const blocks = parseContent('<p> Hello  <b> big</b>\n world </p>\n<p><br></p><p>a<br> b<br></p><p>a&nbsp;&nbsp;b</p>');
  assert.deepEqual(blocks.map(text), ['Hello big world', '', 'a\nb', 'a\u00a0\u00a0b']);
});

test('formatting from tags and from styles', () => {
  const [bold, , plain, , color, , mark] = runs(
    '<p><strong><em>a</em></strong> <b><span style="font-weight: 400">b</span></b> <span style="color: rgb(29, 78, 216); font-size: 24px; text-decoration: underline line-through">c</span> <mark>d</mark></p>'
  );
  assert.deepEqual(bold.marks, { bold: true, italic: true });
  assert.equal(plain.marks.bold, false);
  assert.deepEqual(color.marks, { color: [29, 78, 216, 1], size: 24, underline: true, strike: true });
  assert.deepEqual(mark.marks.background, [255, 255, 0, 1]);
});

test('colors in every way CSS writes them, and none for one that says nothing', () => {
  const color = (value) => runs(`<span style="color: ${value}">a</span>`)[0].marks.color;
  for (const red of ['red', '#f00', '#FF0000', 'rgb(255 0 0)', 'rgba(255, 0, 0, 1)', 'hsl(0, 100%, 50%)', 'hsl(360deg 100% 50% / 100%)']) assert.deepEqual(color(red), [255, 0, 0, 1], red);
  for (const none of ['inherit', 'var(--x)', 'constructor', '#12', 'rgb(a, b, c)', 'transparent']) assert.equal(color(none), undefined, none);
});

test('headings, alignment, indent, line height and direction', () => {
  const [heading, right, indented, arabic, forced] = parseContent(
    '<h2 style="text-align: center">T</h2><p align="right">a</p><p style="padding-left: 80px; line-height: 2">b</p><p>«مرحبا» hello</p><p dir="rtl">hello</p>'
  );
  assert.deepEqual([heading.level, heading.align, heading.dir], [2, 'center', 'ltr']);
  assert.equal(right.align, 'right');
  assert.deepEqual([indented.indent, indented.lineHeight], [80, 2]);
  assert.equal(arabic.dir, 'rtl');
  assert.equal(forced.dir, 'rtl');
});

test('lists: numbers, letters, nesting, and a list put straight into a list', () => {
  const [list] = parseContent('<ol start="3"><li>a</li><li value="9">b<ol type="a"><li>x</li></ol></li><ul><li>loose</li></ul></ol>');
  assert.deepEqual(list.items.map((item) => item.marker), ['3.', '9.']);
  assert.equal(list.items[1].blocks[1].items[0].marker, 'a.');
  assert.equal(list.items[1].blocks[2].items[0].marker, '◦');
  const [deep] = parseContent('<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li></ul>');
  assert.equal(deep.items[0].blocks[1].items[0].blocks[1].items[0].marker, '▪\ufe0e');
  const [roman] = parseContent('<ol type="I" start="4"><li>a</li><li>b</li></ol>');
  assert.deepEqual(roman.items.map((item) => item.marker), ['IV.', 'V.']);
});

test('checklists, from this editor and from Markdown', () => {
  const [own] = parseContent('<ul data-type="checklist"><li data-type="checklist-item" data-checked="true"><p>a</p><ul><li>b</li></ul></li><li data-type="checklist-item" data-checked="false"><p>c</p></li></ul>');
  assert.deepEqual(own.items.map((item) => [item.checked, item.marker]), [[true, ''], [false, '']]);
  assert.equal(own.items[0].blocks[1].items[0].checked, undefined);
  const [markdown] = parseContent('<ul><li><input type="checkbox" checked disabled> a</li><li><input type="checkbox"> b</li></ul>');
  assert.deepEqual(markdown.items.map((item) => item.checked), [true, false]);
});

test('code keeps its lines and its language, and leaves out the copy button', () => {
  const [code] = parseContent('<pre data-lang="js">\n<code class="language-js">if (a &lt; b) {\n  <span>go</span>()\n}\n</code><button>Copy</button></pre>');
  assert.deepEqual([code.type, code.language, code.text], ['code', 'js', 'if (a < b) {\n  go()\n}']);
});

test('pictures: size, side, caption and link', () => {
  const [figure, linked] = parseContent(
    '<figure class="rte-media" data-align="right"><img src="https://a.co/x.png" alt="Cat" width="120" height="60"><figcaption>Our <b>cat</b></figcaption></figure><p><a href="https://a.co"><img src="/y.png" style="width: 50%"></a></p>',
    { baseUrl: 'https://b.co/docs/page' }
  );
  assert.deepEqual([figure.type, figure.align, figure.width, figure.height, figure.alt], ['image', 'right', 120, 60, 'Cat']);
  assert.equal(text({ runs: figure.caption }), 'Our cat');
  assert.deepEqual([linked.src, linked.link, linked.widthPercent], ['https://b.co/y.png', 'https://a.co', 50]);
});

test('a gallery keeps its columns; videos and players keep their address', () => {
  const blocks = parseContent(
    '<figure class="rte-media rte-gallery" data-columns="2"><img src="https://a.co/1.png" alt="1"><a href="https://a.co"><img src="https://a.co/2.png" alt="2"></a></figure><video controls><source src="https://a.co/v.mp4"></video><p><iframe src="https://www.youtube.com/embed/abc" title="Film"></iframe><br></p>'
  );
  assert.deepEqual([blocks[0].columns, blocks[0].images.length, blocks[0].images[1].link], [2, 2, 'https://a.co']);
  assert.deepEqual([blocks[1].kind, blocks[1].src], ['video', 'https://a.co/v.mp4']);
  assert.deepEqual([blocks[2].kind, blocks[2].title], ['embed', 'Film']);
});

test('tables: merged cells find their place', () => {
  const [table] = parseContent('<table><thead><tr><th>a</th><th colspan="2">b</th></tr></thead><tbody><tr><td rowspan="9">c</td><td>d</td><td>e</td></tr><tr><td>f</td><td style="background-color: #ff0">g</td></tr></tbody></table>');
  assert.deepEqual([table.rows, table.columns], [3, 3]);
  assert.deepEqual(table.cells.map((cell) => [cell.row, cell.column, cell.rowSpan, cell.columnSpan]), [[0, 0, 1, 1], [0, 1, 1, 2], [1, 0, 2, 1], [1, 1, 1, 1], [1, 2, 1, 1], [2, 1, 1, 1], [2, 2, 1, 1]]);
  assert.equal(table.cells[0].header, true);
  assert.deepEqual(table.cells[6].background, [255, 255, 0, 1]);
});

test('mentions, comments, merge tags, formulas and footnotes', () => {
  const [mention, , comment, , tag, , formula] = runs(
    '<p><span class="rte-mention" data-mention="true" data-mention-id="u1">@Priya</span> <span class="rte-comment-anchor rte-comment-anchor-resolved" data-comment-id="c1">x</span> <span class="rte-merge-tag">{{ a }}</span> <span class="math-formula" data-math-formula="a^2" data-math-format="latex"><span>drawn</span></span></p>'
  );
  assert.deepEqual(mention.target, { mention: { id: 'u1', text: '@Priya' } });
  assert.deepEqual(comment.target, { comment: { id: 'c1', resolved: true } });
  assert.equal(tag.marks.tag, true);
  assert.deepEqual([formula.formula, formula.format], ['a^2', 'latex']);
  const notes = parseContent('<p>a<sup class="rte-footnote-ref">1</sup></p><section class="rte-footnotes"><ol><li><div>Note</div><a class="rte-footnote-backref" href="#r">↩</a></li></ol></section>');
  assert.deepEqual(notes.map((block) => block.type), ['text', 'rule', 'list']);
  assert.equal(notes[2].items[0].blocks.length, 1);
});

test('nothing that can run, load from the phone or open another app gets through', () => {
  const link = (href) => runs(`<a href="${href}">a</a>`)[0].target?.link;
  for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'java&#10;script:alert(1)', '&#1;javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'intent://x', 'myapp://x', '/relative', '#top']) assert.equal(link(bad), undefined, bad);
  assert.equal(link('mailto:a@b.co'), 'mailto:a@b.co');
  assert.equal(link('//a.co/x'), 'https://a.co/x');
  const image = (src) => parseContent(`<img alt="a" src="${src}">`)[0].src;
  for (const bad of ['file:///a.png', 'content://a', 'javascript:1', 'data:text/html;base64,AAAA', 'data:image/svg+xml;base64,AAAA', 'x.png']) assert.equal(image(bad), undefined, bad);
  assert.equal(image('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
  assert.deepEqual(parseContent('<script>a</script><style>b</style><svg><text>c</text></svg><p style="display: none">d</p><textarea>e</textarea>'), []);
  assert.deepEqual(parseContent('<iframe src="javascript:1"></iframe>'), []);
});

test('suggestions are marked, or accepted', () => {
  const html =
    '<p>a<span class="rte-track-insert" data-track-change="insert">b</span><span class="rte-track-delete" data-track-change="delete">c</span></p>' +
    '<p><span class="rte-track-para" data-track-change="join"></span>d</p>' +
    '<p><span class="rte-track-para" data-track-change="split"></span>e</p>' +
    '<p class="rte-track-block rte-track-block--delete" data-track-change="block-delete">f</p>' +
    '<ul><li>g</li><li class="rte-track-block" data-track-change="block-delete">h</li></ul>';
  const shown = parseContent(html);
  assert.deepEqual(shown[0].runs.map((run) => run.marks.change), [undefined, 'insert', 'delete']);
  assert.deepEqual(shown.slice(1, 4).map(text), ['¶d', '¶e', 'f']);
  assert.equal(shown[3].change, 'delete');
  const accepted = parseContent(html, { changes: 'accept' });
  assert.deepEqual(accepted.slice(0, 2).map(text), ['abd', 'e']);
  assert.equal(accepted.length, 3);
  assert.equal(accepted[2].items.length, 1);
  assert.ok(accepted[0].runs.every((run) => run.marks.change === undefined));
});

test('a break accepted between list items or beside a table joins only text that belongs together', () => {
  const join = '<span class="rte-track-para" data-track-change="join"></span>';
  const [list, ...none] = parseContent(`<ul><li>a</li><li>${join}b</li></ul>`, { changes: 'accept' });
  assert.equal(none.length, 0);
  assert.deepEqual(list.items.map((item) => text(item.blocks[0])), ['ab']);
  const cells = parseContent(`<table><tr><td>a</td><td>${join}b</td></tr></table>`, { changes: 'accept' })[0].cells;
  assert.equal(cells.length, 2);
});

test('plain text for a preview', () => {
  const html = '<h1>Trip</h1><ul data-type="checklist"><li data-checked="true"><p>Pack</p></li></ul><ol><li>Go</li></ol><table><tr><td>a</td><td>b</td></tr></table><p>x<span data-track-change="delete">y</span></p>';
  assert.equal(toPlainText(html), 'Trip\n☑ Pack\n1. Go\na\tb\nx');
  assert.equal(toPlainText('<p>Hello world</p>', { maxLength: 6 }), 'Hello…');
  assert.equal(toPlainText('<p>ab😀cd</p>', { maxLength: 4 }), 'ab…');
});

test('broken and hostile HTML is read, quickly', () => {
  assert.equal(text(parseContent('<p>1 < 2 && a<b')[0]), '1 < 2 && a');
  assert.deepEqual(parseContent('<p title="a > b">x</p>').map(text), ['x']);
  assert.deepEqual(parseContent('<p>a<p>b').map(text), ['a', 'b']);
  assert.equal(parseContent('<p __proto__="x" style="__proto__: a">x</p>').length, 1);
  const hostile = ['<div>'.repeat(2e4), '<'.repeat(1e5), '<a href="'.repeat(1e4), `<p style="${'('.repeat(5e4)}">x`, '<!--'.repeat(2e4), '<ul><li>'.repeat(3e3), '&'.repeat(1e5), `<table><tr>${'<td colspan="9999" rowspan="9999">'.repeat(100)}`];
  for (const html of hostile) {
    const start = performance.now();
    parseContent(html);
    toPlainText(html);
    assert.ok(performance.now() - start < 5000, html.slice(0, 20));
  }
});
