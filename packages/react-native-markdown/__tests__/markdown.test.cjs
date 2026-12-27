// Draws the built package with stand-ins for React Native: every native component is recorded with its props.
const assert = require('node:assert/strict');
const Module = require('node:module');
const { join } = require('node:path');
const { beforeEach, test } = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const h = React.createElement;
let scheme = 'light';
let drawn = [];
const renderText = (children) => (typeof children === 'string' ? children : Array.isArray(children) ? children.map(renderText).join('') : children?.props ? renderText(children.props.children) : '');
const native = {
  Platform: { OS: 'ios' },
  Linking: { openURL: async () => undefined },
  useColorScheme: () => scheme,
  useWindowDimensions: () => ({ width: 390, height: 800, scale: 3, fontScale: 1 }),
  FlatList: ({ data, renderItem }) => h('i', null, data.map((item, index) => h(React.Fragment, { key: index }, renderItem({ item, index })))),
};
for (const type of ['View', 'Text', 'Image', 'Pressable', 'ScrollView']) {
  native[type] = ({ children, ...props }) => {
    drawn.push({ type, ...props, text: renderText(children) });
    return h('i', null, children);
  };
}
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'react-native' ? native : load.call(this, request, ...rest);
};
const { Markdown, MarkdownList } = require(join(__dirname, '..'));
const { highlight, languageOf } = require('../dist/cjs/highlight.js');

function draw(props, Component = Markdown) {
  drawn = [];
  renderToStaticMarkup(h(Component, props));
  return drawn.filter((item) => item.type === 'Text');
}
beforeEach(() => {
  scheme = 'light';
});

test('draws Markdown, by itself and as a list', () => {
  for (const Component of [Markdown, MarkdownList]) {
    const texts = draw({ text: '# Hi\n\n- **a**' }, Component);
    assert.equal(texts.find((item) => item.text === 'Hi').accessibilityRole, 'header');
    assert.equal(texts.filter((item) => item.text === 'a').pop().style.fontWeight, '700');
  }
});

test('draws blocks the app has read already', () => {
  const { parseMarkdown } = require(join(__dirname, '..'));
  const blocks = parseMarkdown('a\n\nb').slice(1);
  assert.deepEqual([...new Set(draw({ blocks }, MarkdownList).map((item) => item.text))], ['b']);
});

test('the cursor follows the last word, and goes when the text is complete', () => {
  assert.ok(draw({ text: '- a **b', streaming: true, cursor: true }).some((item) => item.text === 'a b▍'));
  assert.ok(draw({ text: '', streaming: true, cursor: '…' }).some((item) => item.text === '…'));
  assert.ok(!draw({ text: 'a', cursor: true }).some((item) => item.text.includes('▍')));
});

test('code has its language, its colors and a button to copy it', () => {
  const copied = [];
  const props = { text: '```ts\nconst a = "b";\n```', onCopyCode: (...given) => copied.push(given) };
  const texts = draw(props);
  assert.ok(texts.some((item) => item.text === 'ts'));
  assert.equal(texts.find((item) => item.text === 'const').style.color, '#a3167d');
  drawn.find((item) => item.type === 'Pressable').onPress();
  assert.deepEqual(copied, [['const a = "b";', 'ts']]);
  scheme = 'dark';
  assert.equal(draw({ ...props, codeColors: { string: 'red' } }).find((item) => item.text === '"b"').style.color, 'red');
  assert.equal(draw(props).find((item) => item.text === 'const').style.color, '#ff9bdc');
  assert.ok(!draw({ ...props, highlightCode: false, onCopyCode: undefined }).some((item) => item.text === 'const'));
  assert.ok(!drawn.some((item) => item.type === 'Pressable'));
});

test('your own renderer for code gets what the package would draw', () => {
  const texts = draw({ text: '```\nx\n```', renderers: { code: (block, { children }) => h(React.Fragment, null, h(native.Text, null, `own ${block.text}`), children) } });
  assert.ok(texts.some((item) => item.text === 'own x') && texts.some((item) => item.text === 'x'));
});

test('text that grows draws only its last block again', async () => {
  const { JSDOM } = require('jsdom');
  const { window } = new JSDOM('<div id="root"></div>');
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
  // Node has one of its own from version 21.
  if (!globalThis.navigator) globalThis.navigator = window.navigator;
  const { createRoot } = require('react-dom/client');
  const act = React.act ?? require('react-dom/test-utils').act;
  const root = createRoot(window.document.getElementById('root'));
  const start = `# Head\n\n\`\`\`js\n${'let a;\n'.repeat(70)}\`\`\`\n\n| t | u |\n|---|---|\n| c | d |\n\n- one\n- two\n  - deep\n`;
  // Handlers are new each time, as they are in most apps.
  const show = async (text) => {
    drawn = [];
    await act(async () => root.render(h(Markdown, { text, streaming: true, onCopyCode: () => undefined, onLinkPress: () => undefined })));
    return drawn.filter((item) => item.type === 'Text' && item.text.trim()).map((item) => item.text);
  };
  assert.ok((await show(start)).includes('Head'));
  const again = await show(`${start}- three`);
  assert.ok(again.includes('three'));
  for (const text of ['Head', 'let', 't', 'c', 'one', 'two']) assert.ok(!again.includes(text), `${text} was drawn again`);
  // The row being written, and no other. Its bullet is drawn as a text of its own.
  assert.deepEqual((await show(`${start}- three and`)).filter((text) => text === '•' || text === '◦'), ['•']);
  const next = await show(`${start}- three and\n\nEnd`);
  assert.ok(next.includes('End'));
  for (const text of ['Head', 'let', 'c', 'one', 'two']) assert.ok(!next.includes(text), `${text} was drawn again`);

  // Of long code only the piece at the end is drawn again.
  const code = `\`\`\`js\nlet first;\n${'let a;\n'.repeat(70)}`;
  await show(code);
  const grown = await show(`${code}let last;`);
  assert.ok(grown.some((text) => text.includes('last')) && !grown.some((text) => text.includes('first')));
  await act(async () => root.unmount());
});

const colors = (code, language) => highlight(code, language).tokens.filter((token) => token.kind).map((token) => `${token.kind}:${token.text}`);

test('colors for code, by language', () => {
  assert.deepEqual(colors('// c\nconst f = async (x: Map) => call(`a\nb`, 1.5, \'q\');', 'typescript'), ['comment:// c', 'keyword:const', 'keyword:async', 'type:Map', 'function:call', 'string:`a\nb`', 'number:1.5', "string:'q'"]);
  assert.deepEqual(colors('def f(a):  # note\n  """doc\n  """\n  return None', 'py'), ['keyword:def', 'function:f', 'comment:# note', 'string:"""doc\n  """', 'keyword:return', 'keyword:None']);
  assert.deepEqual(colors('{"a": "b", "n": [1, true]}', 'json'), ['property:"a"', 'string:"b"', 'property:"n"', 'number:1', 'keyword:true']);
  assert.deepEqual(colors('SELECT * FROM t -- x', 'sql'), ['keyword:SELECT', 'keyword:FROM', 'comment:-- x']);
  assert.deepEqual(colors('<a href="x">t</a>', 'html'), ['tag:<a', 'property:href', 'string:"x"', 'tag:>', 'tag:</a>']);
  assert.deepEqual(colors('-a\n+b\n c', 'diff'), ['deleted:-a', 'inserted:+b']);
  assert.deepEqual(colors('curl https://a.co # x', 'bash'), ['comment:# x']);
  assert.deepEqual(colors('.a { font-size: 12px; }', 'css'), ['property:font-size', 'number:12px']);
  assert.deepEqual(colors("fn f<'a>(x: &'a str)", 'rust')[0], 'keyword:fn');
  assert.deepEqual([languageOf('constructor'), languageOf('brainfuck'), languageOf('TSX')], [undefined, undefined, 'js']);
});

test('colors lose no character, in one piece or in several', () => {
  const samples = ['a = `x\n${y}` /* c\n d */ "e\\"" \'f\' 0xff // g\n<b c="d">é 😀 # h -- i', '"""a\n"""\n\'open', '<!-- a\n b --><p\n x=\'1\'>&', '#$%\\'];
  for (const name of ['js', 'c', 'rust', 'php', 'python', 'ruby', 'shell', 'sql', 'json', 'yaml', 'css', 'scss', 'docker', 'html', 'diff', 'none']) {
    for (const code of samples) {
      const whole = highlight(code, name);
      assert.equal(whole.tokens.map((token) => token.text).join(''), code, name);
      let state;
      const parts = code.split('\n').map((line) => {
        const part = highlight(`${line}\n`, name, state);
        state = part.state;
        return part.tokens.map((token) => token.text).join('');
      });
      assert.equal(parts.join(''), `${code}\n`, name);
    }
  }
  const inComment = highlight('x /* a\n', 'js').state;
  assert.equal(highlight('b */ c', 'js', inComment).tokens[0].kind, 'comment');
});

test('long code that grows is colored as if it came at once, and its start is not read again', () => {
  const { piecesOf } = require('../dist/cjs/Code.js');
  const text = `${'let a;\n'.repeat(28)}/* open\n${'still\n'.repeat(40)}*/ let b;\n${'`x\n'.repeat(41)}end`;
  let pieces = [];
  let first;
  for (let end = 0; end <= text.length; end += 13) {
    pieces = piecesOf(text.slice(0, end), 'js', pieces);
    assert.deepEqual(pieces, piecesOf(text.slice(0, end), 'js'));
    if (pieces.length > 2) assert.equal(pieces[0], (first ??= pieces[0]));
  }
  assert.ok(first);
  // Another text, or another language, starts anew.
  assert.deepEqual(piecesOf(`x${text}`, 'js', pieces), piecesOf(`x${text}`, 'js'));
  assert.deepEqual(piecesOf(text, 'py', pieces), piecesOf(text, 'py'));
});

test('the colors of code can be read on their background', () => {
  const { LIGHT_CODE, DARK_CODE } = require('../dist/cjs/Code.js');
  const light = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  for (const [colorsOf, behind] of [[LIGHT_CODE, '#f5f5f5'], [DARK_CODE, '#1b2430']]) for (const [kind, color] of Object.entries(colorsOf)) assert.ok(contrast(color, behind) >= 4.5, `${kind} ${contrast(color, behind)}`);
});
