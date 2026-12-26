// Draws the built package with stand-ins for React Native: every native component is recorded with its props.
const assert = require('node:assert/strict');
const Module = require('node:module');
const { join } = require('node:path');
const { beforeEach, test } = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const h = React.createElement;
const opened = [];
const phone = { scheme: 'light', fontScale: 1 };
let drawn = [];
const component = (type) => {
  const Native = ({ children, ...props }) => {
    drawn.push({ type, ...props, text: renderText(children) });
    return h('i', null, children);
  };
  return Native;
};
const renderText = (children) => (typeof children === 'string' ? children : Array.isArray(children) ? children.map(renderText).join('') : children?.props ? renderText(children.props.children) : '');
const native = {
  Platform: { OS: 'ios' },
  Linking: { openURL: async (url) => void opened.push(url) },
  useColorScheme: () => phone.scheme,
  useWindowDimensions: () => ({ width: 390, height: 800, scale: 3, fontScale: phone.fontScale }),
  FlatList: ({ data, renderItem, ListHeaderComponent }) => h('i', null, ListHeaderComponent, data.map((item, index) => h(React.Fragment, { key: index }, renderItem({ item, index })))),
};
for (const name of ['View', 'Text', 'Image', 'Pressable', 'ScrollView']) native[name] = component(name);
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'react-native' ? native : load.call(this, request, ...rest);
};
const { EditoraContent, EditoraContentList } = require(join(__dirname, '..'));

function draw(html, props = {}) {
  drawn = [];
  renderToStaticMarkup(h(EditoraContent, { html, ...props }));
  return drawn;
}
const withText = (text) => drawn.find((item) => item.type === 'Text' && item.text === text);
const inner = (text) => drawn.filter((item) => item.type === 'Text' && item.text === text).pop();

beforeEach(() => {
  native.Platform.OS = 'ios';
  phone.scheme = 'light';
  phone.fontScale = 1;
  opened.length = 0;
});

test('a heading is a header to screen readers, and larger', () => {
  draw('<h1>Title</h1><p>Text</p>');
  assert.equal(withText('Title').accessibilityRole, 'header');
  assert.equal(withText('Title').style.fontSize, 32);
  assert.deepEqual([withText('Text').style.fontSize, withText('Text').style.lineHeight], [16, 26]);
});

test('a link with bold text in it is one link', () => {
  draw('<p>See <a href="https://a.co">the <b>docs</b></a></p>');
  const links = drawn.filter((item) => item.accessibilityRole === 'link');
  assert.equal(links.length, 1);
  assert.equal(links[0].text, 'the docs');
  links[0].onPress();
  assert.deepEqual(opened, ['https://a.co']);
});

test('presses reach the app: links, mentions, comments and pictures', () => {
  const seen = [];
  const log = (name) => (value) => seen.push([name, value]);
  draw(
    '<p><a href="https://a.co">l</a><span class="rte-mention" data-mention-id="u1">@P</span><span class="rte-comment-anchor" data-comment-id="c1">c</span></p><img src="https://a.co/x.png" alt="X">',
    { onLinkPress: log('link'), onMentionPress: log('mention'), onCommentPress: log('comment'), onImagePress: log('image') }
  );
  for (const item of drawn) item.onPress?.();
  assert.deepEqual(seen.sort(), [
    ['comment', { id: 'c1', resolved: false }],
    ['image', { src: 'https://a.co/x.png', alt: 'X' }],
    ['link', 'https://a.co'],
    ['mention', { id: 'u1', text: '@P' }],
  ]);
  assert.deepEqual(opened, []);
});

test('without a handler comments are not highlighted and mentions are not buttons', () => {
  draw('<p><span class="rte-mention" data-mention-id="u1">@P</span><span class="rte-comment-anchor" data-comment-id="c1">c</span></p>');
  assert.equal(inner('c').style.backgroundColor, undefined);
  assert.ok(drawn.every((item) => !item.onPress));
});

test('a color someone chose stays on a light page and is made readable on a dark one', () => {
  const html = '<p><span style="color: #000">black</span><span style="background-color: #fef08a">marked</span></p>';
  draw(html);
  assert.equal(inner('black').style.color, 'rgb(0, 0, 0)');
  phone.scheme = 'dark';
  draw(html);
  assert.equal(inner('black').style.color, 'rgb(236, 243, 255)');
  assert.equal(inner('marked').style.backgroundColor, 'rgb(254, 240, 138)');
  assert.equal(inner('marked').style.color, 'rgb(0, 0, 0)');
  draw('<p><span style="color: rgb(29, 78, 216)">blue</span></p>');
  const [red, , blue] = inner('blue').style.color.match(/\d+/g).map(Number);
  assert.ok(blue > 200 && red > 40, inner('blue').style.color);
  draw(html, { colorScheme: 'light' });
  assert.equal(inner('black').style.color, 'rgb(0, 0, 0)');
});

test('Arabic starts from the right on every platform', () => {
  draw('<p>مرحبا</p><p style="text-align: left">مرحبا</p>');
  assert.deepEqual(drawn.filter((item) => item.type === 'Text' && item.style.writingDirection).map((item) => item.style.textAlign), ['left', 'right']);
  native.Platform.OS = 'web';
  draw('<p>مرحبا</p>');
  assert.equal(withText('مرحبا').style.textAlign, 'right');
});

test('the number of an Arabic list has its dot on the left, and every bullet the same room', () => {
  draw('<ol><li>مرحبا</li></ol>');
  assert.equal(withText('1.').style.writingDirection, 'rtl');
  const room = (style) => {
    draw(`<ul style="list-style-type: ${style}"><li>a</li></ul>`);
    return drawn.find((item) => item.type === 'View' && item.style?.width).style.width;
  };
  assert.equal(room('square'), room('disc'));
});

test('raised numbers use the characters made for them, other text is smaller', () => {
  draw('<p>m<sup>2</sup> 4<sup>th</sup> H<sub>2</sub></p>');
  assert.ok(inner('²') && inner('₂'));
  assert.equal(inner('th').style.fontSize, 12);
});

test('custom fonts: a family per style, which is not made bold again', () => {
  draw('<p>a<b>b</b></p>', { theme: { fontFamily: { regular: 'R', bold: 'B' } } });
  assert.deepEqual([inner('b').style.fontFamily, inner('b').style.fontWeight], ['B', 'normal']);
  assert.equal(inner('a').style.fontFamily, 'R');
});

test('sizes given in the document follow the text size of the theme', () => {
  draw('<p><span style="font-size: 32px">big</span></p>', { theme: { fontSize: 20 } });
  assert.equal(inner('big').style.fontSize, 40);
  assert.equal(withText('big').style.lineHeight, 64);
});

test('a checklist says what is done, in the words of the app', () => {
  draw('<ul data-type="checklist"><li data-checked="true"><p>a</p></li><li data-checked="false"><p>b</p></li></ul>', { labels: { checked: 'Fertig' } });
  assert.deepEqual(drawn.map((item) => item.accessibilityLabel).filter(Boolean), ['Fertig', 'Not done']);
  assert.match(inner('a').style.textDecorationLine, /line-through/);
  assert.equal(inner('b').style.textDecorationLine, undefined);
});

test('a wide table scrolls sideways and a narrow one fills the width', () => {
  draw(`<table><tr>${'<td>quite a long cell</td>'.repeat(5)}</tr></table>`);
  assert.equal(drawn.filter((item) => item.type === 'ScrollView' && item.horizontal).length, 1);
  draw('<table><tr><td>a</td><td>b</td></tr></table>');
  assert.equal(drawn.filter((item) => item.type === 'ScrollView').length, 0);
});

test('columns grow with the text size of the phone, so that words stay whole', () => {
  const width = () => {
    draw('<table><tr><th>Name</th><td>quite a long cell with a lot of text in it</td></tr></table>');
    return drawn.find((item) => item.type === 'View' && item.style?.borderEndWidth).style.width;
  };
  const normal = width();
  phone.fontScale = 2;
  assert.ok(width() >= 4 * 0.7 * 32 + 20 && width() > normal);
});

test('pictures: a picture with no address shows its description, sources can carry a token', () => {
  draw('<img src="file:///x.png" alt="A cat">');
  assert.ok(withText('A cat'));
  draw('<img src="https://a.co/x.png" alt="A cat" width="100" height="50">', { imageSource: (uri) => ({ uri, headers: { Authorization: 't' } }) });
  const image = drawn.find((item) => item.type === 'Image');
  assert.deepEqual([image.source.headers.Authorization, image.accessibilityLabel, image.style.aspectRatio], ['t', 'A cat', 2]);
  assert.ok(drawn.some((item) => item.type === 'View' && item.style?.width === 100 && item.style.maxWidth === '100%'));
});

test('an embedded video opens the page people watch it on', () => {
  draw('<iframe src="https://www.youtube.com/embed/abc" title="Film"></iframe>');
  const card = drawn.find((item) => item.type === 'Pressable');
  assert.equal(card.accessibilityLabel, 'Embedded content, Film, youtube.com');
  card.onPress();
  assert.deepEqual(opened, ['https://www.youtube.com/watch?v=abc']);
});

test('the app can draw a kind of content itself, or leave one to the viewer', () => {
  const Text = native.Text;
  draw('<div class="math-block" data-math-formula="x^2">a</div><p><span class="math-formula" data-math-formula="y">b</span></p><pre>code</pre>', {
    renderers: { formula: ({ formula, inline }) => (inline ? undefined : h(Text, null, `drawn ${formula}`)), code: (block, { children }) => children },
  });
  assert.ok(withText('drawn x^2') && withText('y') && withText('code'));
});

test('suggestions are colored; accepted, they are plain text', () => {
  const html = '<p>a<span data-track-change="insert">b</span><span data-track-change="delete">c</span></p>';
  draw(html);
  assert.match(inner('b').style.textDecorationLine, /underline/);
  assert.match(inner('c').style.textDecorationLine, /line-through/);
  draw(html, { changes: 'accept' });
  assert.ok(withText('ab'));
});

test('the list draws the same blocks, with room for a header', () => {
  drawn = [];
  const Text = native.Text;
  renderToStaticMarkup(h(EditoraContentList, { html: '<p>one</p><p>two</p>', listProps: { ListHeaderComponent: h(Text, null, 'top') } }));
  assert.ok(withText('top') && withText('one') && withText('two'));
});
