// Uses the built package in a browser page, with stand-ins for React Native and for the page in the WebView.
const assert = require('node:assert/strict');
const Module = require('node:module');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { afterEach, test } = require('node:test');
const { JSDOM } = require('jsdom');

const { window } = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true });
Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
if (typeof navigator === 'undefined') globalThis.navigator = window.navigator; // Before Node 21.
const React = require('react');
const { createRoot } = require('react-dom/client');
const { createElement: h } = React;
const act = React.act ?? require('react-dom/test-utils').act;

const said = [];
const opened = [];
const backs = new Set();
let scrolled = [];
let web; // The WebView on the page: its props, what it was sent, and `tell` to answer.
let webs = 0;
const flat = (style) => (Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : style || {});
const box = (type, tag = 'div') => React.forwardRef(({ children, style, onPress, disabled, onLayout, ...props }, ref) => {
  const state = props.accessibilityState ?? {};
  React.useEffect(() => onLayout?.({ nativeEvent: { layout: { width: 400, height: 800 } } }), []);
  return h(tag, {
    ref, 'data-type': type, role: props.accessibilityRole, 'aria-label': props.accessibilityLabel, 'aria-disabled': disabled || undefined, 'aria-selected': state.selected, 'data-test': props.testID,
    'data-look': JSON.stringify(flat(typeof style === 'function' ? style({ pressed: false }) : style)), onClick: onPress && !disabled ? onPress : undefined,
  }, typeof children === 'function' ? children({ pressed: false }) : children);
});
class FlatList extends React.Component {
  scrollToIndex(to) { scrolled.push(to.index); }
  scrollToOffset() {}
  render() {
    const { data, renderItem, ListFooterComponent } = this.props;
    return h('div', null, data.map((item, index) => h(React.Fragment, { key: index }, renderItem({ item, index }))), ListFooterComponent);
  }
}
let fields = {};
const value = class { setValue() {} stopAnimation() {} };
const native = {
  Platform: { OS: 'android' }, PixelRatio: { get: () => 3 }, I18nManager: { isRTL: false }, Linking: { openURL: async (url) => opened.push(url) },
  BackHandler: { addEventListener: (_, handler) => { backs.add(handler); return { remove: () => backs.delete(handler) }; } },
  AccessibilityInfo: { announceForAccessibility: (text) => said.push(text) }, PanResponder: { create: () => ({ panHandlers: {} }) },
  useColorScheme: () => 'light', useWindowDimensions: () => ({ width: 390, height: 800, fontScale: 1 }),
  FlatList, TextInput: (props) => { fields[props.accessibilityLabel] = props; return h('output', { 'aria-label': props.accessibilityLabel }, props.value); },
  Image: Object.assign(({ source }) => h('img', { src: source.uri }), { getSize: (uri, done, failed) => setTimeout(() => (uri.includes('broken') ? failed() : done(800, 400))) }),
};
for (const name of ['View', 'Pressable', 'ScrollView', 'ActivityIndicator']) native[name] = box(name);
native.Text = box('Text', 'span');
native.Animated = { View: native.View, Value: value, timing: () => ({ start() {} }) };
class WebView extends React.Component {
  constructor(props) {
    super(props);
    webs += 1;
    web = this;
    this.sent = [];
  }
  postMessage(message) { this.sent.push(JSON.parse(message)); }
  tell(message) { return act(async () => this.props.onMessage({ nativeEvent: { data: JSON.stringify(message) } })); }
  render() { return h('iframe'); }
}
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'react-native' ? native : request === 'react-native-webview' ? { WebView } : load.call(this, request, ...rest);
};
const { DocumentPreview, PdfView } = require(join(__dirname, '..'));

window.Element.prototype.scrollTo = () => {}; // Of the ScrollView.
const page = window.document.getElementById('root');
let root;
const once = (time) => act(() => new Promise((resolve) => setTimeout(resolve, time)));
// Effects run at the end of an `act`, and what they start needs another one.
const settle = async (time = 60) => { await once(time); await once(time); };
const ref = React.createRef();
async function show(props, Component = DocumentPreview) {
  root ??= createRoot(page);
  await act(async () => root.render(h(Component, { ref, ...props })));
  await settle();
}
const button = (name) => Array.from(page.querySelectorAll('[role=button]')).find((node) => (node.getAttribute('aria-label') ?? node.textContent) === name);
async function press(name) {
  assert.ok(button(name), `no button "${name}" in: ${page.textContent}`);
  await act(async () => button(name).click());
}
const type = (field, text) => act(async () => fields[field].onChangeText(text));
const plain = (color) => (color?.startsWith('#') ? color.match(/[\da-f]{2}/g).map((pair) => parseInt(pair, 16)).join() : color?.match(/\d+/g)?.slice(0, 3).join());
const marked = (color) => Array.from(page.querySelectorAll('[data-type=Text]')).filter((node) => plain(JSON.parse(node.dataset.look).backgroundColor) === plain(color)).map((node) => node.textContent);
const last = (kind) => web.sent.filter((message) => message.type === kind).at(-1);
const guide = new Uint8Array(readFileSync(join(__dirname, 'fixtures/guide.pdf')));
const PDF = { data: guide, name: 'guide.pdf' };
const outline = [{ title: 'Chapter 1', level: 0, page: 1 }, { title: 'Part', level: 1, page: 2 }];
async function openPdf(props) {
  await show({ source: PDF, ...props });
  await web.tell({ type: 'ready' });
  await web.tell({ type: 'more' });
  await settle(10);
  await web.tell({ type: 'open', pages: 8, title: 'Guide', outline });
}
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  assert.equal(backs.size, 0);
  Object.assign(globalThis, { said: undefined });
  said.length = opened.length = webs = 0;
  scrolled = [];
  fields = {};
});

const atStart = Object.keys(require.cache);
test('what reads PDF and Word files is not loaded with the app', () => {
  assert.ok(atStart.some((file) => file.endsWith('PdfView.js')));
  assert.deepEqual(atStart.filter((file) => /\.generated\.js$|react-native-documents/.test(file)), []);
});

test('a PDF file goes to the page in parts, and its pages, contents and links work', async () => {
  const details = [];
  const pages = [];
  await openPdf({ onOpen: (info) => details.push(info), onPageChange: (to) => pages.push(to), initialPage: 3, insets: { bottom: 34 } });
  const start = last('open');
  assert.deepEqual([start.length, start.page, start.fit, start.look.insets], [guide.length, 3, 'width', { top: 0, bottom: 34 }]);
  assert.deepEqual(new Uint8Array(Buffer.from(web.sent.filter((message) => message.type === 'part').map((message) => message.data).join(''), 'base64')), guide);
  assert.equal(last('part').isLast, true);
  assert.deepEqual(details, [{ kind: 'pdf', name: 'guide.pdf', size: guide.length, pages: 8, title: 'Guide' }]);
  await web.tell({ type: 'page', page: 4 });
  assert.deepEqual(pages, [4]);
  assert.match(page.textContent, /guide\.pdfPage 4 of 8/);
  await press('Contents');
  assert.equal(backs.size, 1);
  await press('Part2');
  assert.deepEqual(last('outline'), { type: 'outline', index: 1 });
  assert.equal(button('Part2'), undefined);
  await press('Page 4 of 8');
  assert.equal(fields['Go to page'].keyboardAppearance, 'light');
  await type('Go to page', '99');
  await act(async () => fields['Go to page'].onSubmitEditing({ nativeEvent: { text: '99' } }));
  assert.equal(last('go'), undefined);
  await type('Go to page', 'x6');
  await press('Go');
  assert.deepEqual(last('go'), { type: 'go', page: 6 });
  await web.tell({ type: 'link', url: 'https://example.com/' });
  await web.tell({ type: 'link', url: 'javascript:alert(1)' });
  await web.tell({ type: 'link', url: 'intent://x' });
  assert.deepEqual(opened, ['https://example.com/']);
  await act(async () => { ref.current.zoomTo('page'); ref.current.zoomBy(2); ref.current.goToPage(2); });
  assert.deepEqual(web.sent.slice(-3), [{ type: 'zoom', to: 'page' }, { type: 'zoom', by: 2 }, { type: 'go', page: 2 }]);
});

test('large files are sent one part after the other', async () => {
  const data = new Uint8Array(2e6);
  data.set(guide);
  await show({ source: { data } });
  await web.tell({ type: 'ready' });
  for (let part = 0; part < 3; part += 1) {
    assert.equal(web.sent.filter((message) => message.type === 'part').length, part);
    await web.tell({ type: 'more' });
    await settle(10);
  }
  const parts = web.sent.filter((message) => message.type === 'part');
  assert.deepEqual(parts.map((part) => part.isLast), [false, false, true]);
  assert.equal(Buffer.concat(parts.map((part) => Buffer.from(part.data, 'base64'))).length, 2e6);
});

test('searches a PDF file while people type, and closes with the back button', async () => {
  await openPdf();
  await press('Search');
  await type('Search in document', 'her');
  await type('Search in document', 'heron');
  assert.equal(last('search'), undefined, 'it waits for people to stop typing');
  await settle(300);
  assert.deepEqual(web.sent.filter((message) => message.type === 'search').map((message) => message.text), ['heron']);
  assert.equal(button('Next').getAttribute('aria-disabled'), 'true');
  await web.tell({ type: 'matches', current: 1, total: 7, isDone: false });
  assert.deepEqual(said, []);
  await web.tell({ type: 'matches', current: 1, total: 7, isDone: true });
  assert.deepEqual(said, ['1 of 7']);
  await press('Next');
  await press('Previous');
  assert.deepEqual(web.sent.slice(-2), [{ type: 'match', step: 1 }, { type: 'match', step: -1 }]);
  await press('Match case');
  assert.equal(last('search').matchCase, true);
  await web.tell({ type: 'matches', current: 0, total: 0, isDone: true });
  assert.match(page.textContent, /Not found/);
  await act(async () => assert.equal([...backs][0](), true));
  assert.equal(last('search').text, '');
  assert.equal(button('Next'), undefined);
});

test('a search asked for before the document is open starts once it is', async () => {
  await show({ source: PDF, onOpen: () => ref.current.search('heron') });
  await web.tell({ type: 'ready' });
  await web.tell({ type: 'open', pages: 1, outline: [] });
  assert.equal(last('search').text, 'heron');
  assert.equal(fields['Search in document'].value, 'heron');
});

test('a search asked for while the file is on its way is not lost', async () => {
  function Early() {
    const preview = React.useRef(null);
    React.useEffect(() => preview.current.search('heron'), []);
    return React.createElement(DocumentPreview, { ref: preview, source: { data: '# Birds\n\nA heron by the river.', name: 'birds.md' } });
  }
  await show({}, Early);
  assert.equal(fields['Search in document'].value, 'heron');
});

test('asks for the password until it is the right one', async () => {
  await show({ source: PDF });
  await web.tell({ type: 'ready' });
  await web.tell({ type: 'password', wasWrong: false });
  const label = 'This file has a password';
  await type(label, 'nope');
  await press('Open');
  assert.deepEqual(last('password'), { type: 'password', value: 'nope' });
  await web.tell({ type: 'password', wasWrong: true });
  assert.match(page.textContent, /That is not the password/);
  assert.equal(fields[label].value, '');
  // Return comes before the letters were drawn.
  await act(async () => fields[label].onSubmitEditing({ nativeEvent: { text: 'heron' } }));
  assert.deepEqual(last('password').value, 'heron');
  await web.tell({ type: 'open', pages: 1, outline: [] });
  assert.doesNotMatch(page.textContent, /password/);
  // The phone ends the page: it opens again at the same place, without asking again.
  await web.tell({ type: 'page', page: 1 });
  await act(async () => web.props.onRenderProcessGone());
  await web.tell({ type: 'ready' });
  assert.equal(last('open').password, 'heron');
});

test('goes on where it was when the phone ends the page, but not for ever', async () => {
  const errors = [];
  let count = 0;
  await openPdf({ onError: (error) => errors.push(error.code), onOpen: () => { count += 1; } });
  await web.tell({ type: 'page', page: 7 });
  await act(async () => ref.current.search('heron'));
  await act(async () => web.props.onContentProcessDidTerminate());
  assert.equal(webs, 2);
  await web.tell({ type: 'ready' });
  assert.equal(last('open').page, 7);
  await web.tell({ type: 'open', pages: 8, outline });
  assert.equal(last('search').text, 'heron');
  assert.equal(count, 1);
  await act(async () => web.props.onRenderProcessGone());
  assert.deepEqual(errors, []);
  await act(async () => web.props.onRenderProcessGone());
  assert.deepEqual(errors, ['damaged']);
  assert.match(page.textContent, /damaged/);
});

test('gives the page the files it asks for, and nothing else', async () => {
  const { CMAPS } = require('../cjk');
  await show({ source: PDF, cjk: CMAPS });
  await web.tell({ type: 'ready' });
  await web.tell({ type: 'resource', id: 1, kind: 'wasmUrl', name: 'openjpeg.wasm' });
  await web.tell({ type: 'resource', id: 2, kind: 'cMapUrl', name: 'UniJIS-UCS2-H.bcmap' });
  await web.tell({ type: 'resource', id: 3, kind: 'cMapUrl', name: '../secret' });
  const given = web.sent.filter((message) => message.type === 'resource');
  assert.deepEqual(given.map((message) => message.data?.length > 1000), [true, true, false]);
  assert.equal(given[2].data, null);
  assert.equal(web.props.onShouldStartLoadWithRequest({ url: 'https://example.com' }), false);
  assert.equal(web.props.onShouldStartLoadWithRequest({ url: 'about:blank' }), true);
});

test('says what is wrong with a file, with the size and ways out', async () => {
  const errors = [];
  let shared;
  const source = { data: new Uint8Array([80, 75, 3, 4, 0]), name: 'sums.xlsx' };
  await show({ source, onError: (error) => errors.push(error.code), onShare: (given) => { shared = given; } });
  assert.deepEqual(errors, ['unsupported']);
  assert.match(page.textContent, /There is no preview for this kind of file\.sums\.xlsx · 5 B/);
  await press('Share');
  assert.equal(shared, source);
  await show({ source: { data: '' }, onError: (error) => errors.push(error.code) });
  await show({ source: { data: new Uint8Array([80, 75, 3, 4, 0]), name: 'a.docx' }, onError: (error) => errors.push(error.code) });
  await show({ source: { data: guide }, maxSize: 10, onError: (error) => errors.push(error.code), renderError: ({ error }) => h('b', null, `own ${error.code}`) });
  assert.deepEqual(errors.slice(1, 2), ['damaged']);
  assert.deepEqual(errors.slice(3), ['too-large']);
  assert.match(page.textContent, /own too-large/);
  await openPdf({ onError: (error) => errors.push(error.code) });
  await web.tell({ type: 'error', code: 'outdated', message: 'x' });
  assert.equal(errors.at(-1), 'outdated');
});

test('tries again after the connection was gone, and follows a new address', async () => {
  const sent = [];
  let isDown = true;
  globalThis.XMLHttpRequest = class {
    open(_, url) { this.url = url; }
    setRequestHeader() {}
    getResponseHeader() { return null; }
    abort() { sent.push(`stop ${this.url}`); }
    send() {
      sent.push(this.url);
      if (this.url.includes('slow')) return;
      const bytes = Buffer.from(`text of ${this.url}`);
      setTimeout(() => (isDown ? this.onerror() : Object.assign(this, { status: 200, response: { size: bytes.length, slice: (a, b) => ({ part: bytes.subarray(a, b) }) } }).onload()));
    }
  };
  globalThis.FileReader = class { readAsText({ part }) { this.result = part.toString(); setTimeout(() => this.onload()); } readAsDataURL({ part }) { this.result = `data:;base64,${part.toString('base64')}`; setTimeout(() => this.onload()); } };
  const source = (name) => ({ uri: `https://example.com/${name}.txt`, headers: { a: 'b' } });
  await show({ source: source('one') });
  assert.match(page.textContent, /could not be loaded/);
  isDown = false;
  await press('Try again');
  await settle();
  assert.match(page.textContent, /text of https:\/\/example.com\/one.txt/);
  await show({ source: source('one') });
  assert.equal(sent.filter((line) => !line.startsWith('stop')).length, 2, 'the same address in a new object is not loaded again');
  sent.length = 0;
  await show({ source: source('slow') });
  await show({ source: source('two') });
  assert.deepEqual(sent, ['stop https://example.com/one.txt', 'https://example.com/slow.txt', 'stop https://example.com/slow.txt', 'https://example.com/two.txt']);
  assert.match(page.textContent, /two\.txt/);
});

test('finds words in Markdown, code, text and tables, one after the other', async () => {
  const look = { found: '#fde68a', active: '#fb923c' };
  const cases = [
    { source: { data: '# Heron\n\nA **her**on.\n\n- heron', name: 'a.md' }, items: [0, 1, 2], kind: 'markdown' },
    { source: { data: '<h1>Heron</h1><p>heron</p><script>heron</script><p>heron</p>', name: 'a.html' }, items: [0, 1, 2], kind: 'html' },
    { source: { data: 'const heron = 1;\n\n// heron\nheron()', name: 'a.ts' }, items: [0, 2, 3], kind: 'code' },
    { source: { data: 'heron\nheron\n\nheron' }, items: [0, 1, 3], kind: 'text' },
    { source: { data: 'bird,n\nheron,1\n"heron, heron",2', name: 'a.csv' }, items: [0, 1, 1], kind: 'table' },
  ];
  for (const { source, items, kind } of cases) {
    const kinds = [];
    await show({ source, onOpen: (info) => kinds.push(info.kind) });
    assert.deepEqual(kinds, [kind]);
    scrolled = [];
    await act(async () => ref.current.search('HERON'));
    assert.equal(marked(look.active).join('').toLowerCase(), 'heron', kind);
    assert.match(page.textContent, /1 of 3/);
    await press('Next');
    await press('Next');
    assert.match(page.textContent, /3 of 3/);
    assert.ok(marked(look.found).join('').length >= 10);
    assert.deepEqual([...new Set(scrolled)], [...new Set(items)], kind);
    await press('Next');
    assert.match(page.textContent, /1 of 3/, 'and from the start');
    await act(async () => ref.current.search('', {}));
    assert.deepEqual(marked(look.active), []);
  }
});

test('opens Word files, and leaves out pictures the app does not allow', async () => {
  const { exportWord } = require('@editora/react-native-documents/word');
  const { data } = await exportWord('<h1>Offer</h1><p>For <strong>Priya</strong></p>');
  const errors = [];
  await show({ source: { data, name: 'offer.docx' }, onError: (error) => errors.push(error) });
  await settle(400);
  assert.deepEqual(errors, []);
  assert.match(page.textContent, /offer\.docx.*OfferFor Priya/);
  await show({ source: { data: '![a](https://track.example/x.png) ![b](https://ok.example/y.png)', name: 'a.md' }, allowImage: (src) => src.includes('ok.example') });
  assert.deepEqual(Array.from(page.querySelectorAll('img'), (image) => image.src), ['https://ok.example/y.png']);
});

test('shows pictures, and says so when one is broken', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await show({ source: { data: new Uint8Array(png), name: 'x.png' } });
  assert.match(page.querySelector('img').src, /^data:image\/png;base64,iVBOR/);
  assert.equal(button('Search'), undefined);
  assert.ok(page.querySelector('[role=image][aria-label="x.png"]'));
});

test('buttons, labels and the header belong to the app', async () => {
  let closed = 0;
  await show({ source: { data: 'hi' }, title: 'Brief', onClose: () => { closed += 1; }, labels: { close: 'Schließen', search: 'Suchen', errors: { network: 'x' } }, actions: h('b', null, 'mine') });
  await press('Schließen');
  assert.equal(closed, 1);
  assert.match(page.textContent, /Brief2 B.*mine/);
  assert.ok(button('Suchen'));
  await show({ source: { data: 'hi' }, header: false });
  assert.equal(page.textContent, 'hi');
});

test('the PDF view alone tells everything to the app', async () => {
  const told = [];
  const tell = (name) => (...given) => told.push([name, ...given]);
  await show({ source: PDF, onOpen: tell('open'), onZoomChange: tell('zoom'), onTap: tell('tap'), onError: (error) => told.push(['error', error.code]), darkPages: true, insets: { top: 50 } }, PdfView);
  await web.tell({ type: 'ready' });
  assert.deepEqual([last('open').look.isDark, last('open').look.insets.top], [true, 50]);
  await web.tell({ type: 'open', pages: 2, outline: [] });
  await web.tell({ type: 'zoom', zoom: 1.5 });
  await web.tell({ type: 'tap' });
  await act(async () => web.props.onMessage({ nativeEvent: { data: 'not ours' } }));
  await act(async () => ref.current.search('x', { wholeWords: true }));
  assert.equal(last('search').wholeWords, true);
  await show({ source: PDF, onOpen: tell('open'), onError: (error) => told.push(['error', error.code]), insets: { top: 80 } }, PdfView);
  assert.equal(last('look').look.insets.top, 80);
  await web.tell({ type: 'password', wasWrong: false });
  assert.deepEqual(told.map(([name, first]) => [name, first?.pages ?? first]), [['open', 2], ['zoom', 1.5], ['tap', undefined], ['error', 'protected']]);
});
