// Several people in one document: the React Native editor as built, in Chromium and WebKit, the web editor, and
// @editora/collab-server between them. The native side is the real one, run in Node instead of on a phone.
// Usage: node scripts/check-collaboration.mjs <path to playwright-core> [part of a name], after `npm run build`.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

const require = createRequire(import.meta.url);
const playwright = require(process.argv[2] ? resolve(process.argv[2]) : 'playwright-core');
const only = process.argv[3];
const { EditorController } = require('../dist/controller.js');
const { EDITOR_PAGE } = require('../dist/editorPage.generated.js');
const { parseFromPage } = require('../dist/protocol.js');

const here = dirname(fileURLToPath(import.meta.url));
const cache = resolve(here, '../node_modules/.cache/check-collaboration');
mkdirSync(cache, { recursive: true });
const lib = (entry, extra = {}, options = {}) =>
  build({
    configFile: false,
    logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { emptyOutDir: false, outDir: cache, minify: false, target: 'es2022', lib: { entry, name: 'Peer', formats: ['iife'], ...extra }, ...options },
  });
const [web] = await Promise.all([
  lib(resolve(here, 'web-peer.ts'), { fileName: () => 'web.js' }, { write: false, rollupOptions: { output: { inlineDynamicImports: true } } }),
  lib(resolve(here, 'collab-server.ts'), { formats: ['es'], fileName: () => 'server.mjs' }, { ssr: true, rollupOptions: { external: (id) => !/^[./]/.test(id) || id.includes('/node_modules/'), output: { entryFileNames: 'server.mjs' } } }),
]);
const WEB_SCRIPT = [web].flat()[0].output.find(({ type }) => type === 'chunk').code.replace(/<\/script/gi, '<\\/script');
const WEB_STYLE = [web].flat()[0].output.filter(({ type }) => type === 'asset').map(({ source }) => source).join('\n');
const { createCollabServer, createToken } = await import(pathToFileURL(resolve(cache, 'server.mjs')).href);

const secret = 'only-for-these-checks-'.repeat(3);
const server = createCollabServer({ secret, storage: null });
const port = 41300 + (process.pid % 1000);
await server.listen(port);
const url = `ws://127.0.0.1:${port}`;

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
/** Waits until `read` gives what `test` wants, and says what it was when it does not. */
async function until(read, test, what) {
  const end = Date.now() + 8000;
  let value;
  do {
    value = await read();
    if (typeof test === 'function' ? test(value) : value === test) return value;
    await wait(40);
  } while (Date.now() < end);
  assert.fail(`${what ?? 'waited for'} ${typeof test === 'function' ? test : test}\n  got ${typeof value === 'string' ? value : JSON.stringify(value)}`);
}
const bare = (html) => html.replace(/ (style|class|id|title|data-track-[\w-]+|data-comment-id)="[^"]*"/g, '');
const tokenFor = (room, name, role = 'editor', expiresIn = 600) => createToken(secret, { sub: name.toLowerCase(), name, room, role }, { expiresIn });

let rooms = 0;
/** The people of one check, who all leave at its end. */
function group(browsers) {
  const room = `check-${rooms++}`;
  const errors = [];
  const contexts = [];
  return {
    room,
    errors,
    /** Someone on a phone. */
    async phone(name, { browser = 'chromium', role, options = {}, collaboration = {}, config = {}, comments } = {}) {
      const context = await browsers[browser].newContext({ viewport: { width: 390, height: 600 }, hasTouch: true });
      contexts.push(context);
      const editor = new EditorController({ html: '', shared: true, ...config });
      const reported = [];
      editor.callbacks = { onError: (message) => reported.push(message) };
      if (comments) editor.setComments({ currentUser: { id: name.toLowerCase(), name }, ...comments });
      const token = role === null ? undefined : () => tokenFor(room, name, role);
      editor.setCollaboration({ url, room, token, ...collaboration });
      let page;
      const start = async () => {
        page = await context.newPage();
        page.on('pageerror', (error) => errors.push(`${name}: ${error.message}`));
        page.on('console', (message) => message.type() === 'error' && errors.push(`${name}: ${message.text()}`));
        await page.exposeFunction('__post', (data) => editor.receive(parseFromPage(data)));
        await page.addInitScript(() => (window.ReactNativeWebView = { postMessage: (data) => window.__post(data) }));
        await page.route('http://page.test/**', (route) => route.fulfill({ contentType: 'text/html', body: EDITOR_PAGE }));
        await page.route('https://photos.test/**', (route) => route.fulfill({ contentType: 'image/png', body: Buffer.from(PNG.split(',')[1], 'base64') }));
        // In the order they are sent, as the WebView runs them.
        let last = Promise.resolve();
        const current = page;
        editor.attach({ injectJavaScript: (script) => (last = last.then(() => current.evaluate(script)).catch(() => {})) });
        await page.goto('http://page.test/');
      };
      await start();
      const phone = {
        editor,
        reported,
        get page() {
          return page;
        },
        status: () => editor.collaboration.getState().status,
        joined: async () => {
          await until(phone.status, 'connected', `${name} is`);
          await until(() => page.evaluate(() => document.querySelector('.editora-content')?.contentEditable), role === 'viewer' ? 'false' : 'true', `${name}'s text can be edited:`);
          return phone;
        },
        html: () => editor.getHTML(),
        text: () => page.evaluate(() => [...document.querySelectorAll('.editora-content :is(p, h1, h2, li)')].filter((block) => !block.querySelector('p, li')).map((block) => block.textContent).join('|')),
        has: (test) => until(async () => bare(await editor.getHTML()), test, `${name} has`),
        shows: (test) => until(phone.text, test, `${name} sees`),
        /** The caret at `offset` of the text that begins with `text`. */
        caret: async (text, offset, to = offset) => {
          await page.evaluate(([t, from, end]) => {
            const content = document.querySelector('.editora-content');
            content.focus();
            const texts = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
            let node = texts.nextNode();
            while (node && !node.data.startsWith(t)) node = texts.nextNode();
            if (!node) throw new Error(`No text "${t}" in ${content.innerHTML}`);
            document.getSelection().setBaseAndExtent(node, from, node, end);
          }, [text, offset, to]);
          await wait(60);
        },
        type: (text) => page.keyboard.type(text, { delay: 15 }),
        run: async (command, value) => {
          editor.run(command, value);
          await wait(120);
        },
        /** The system ends the page to free memory, and the app starts it again. */
        restart: async () => {
          const old = page;
          editor.stop();
          await old.close();
          await start();
        },
        /** What the page tells the app waits, as on a slow phone, until the returned function is called. */
        hold: () => {
          const { receive } = editor;
          const waiting = [];
          editor.receive = (message) => void waiting.push(message);
          return () => {
            editor.receive = receive;
            waiting.forEach((message) => editor.receive(message));
          };
        },
        leave: () => editor.attach(null),
      };
      contexts.push({ close: () => phone.leave() });
      return phone;
    },
    /** Someone in the web editor. */
    async web({ browser = 'chromium' } = {}) {
      const context = await browsers[browser].newContext({ viewport: { width: 900, height: 700 } });
      contexts.push(context);
      const page = await context.newPage();
      page.on('pageerror', (error) => errors.push(`web: ${error.message}`));
      await page.route('http://web.test/**', (route) => route.fulfill({ contentType: 'text/html', body: `<!doctype html><style>${WEB_STYLE}</style><body><script>${WEB_SCRIPT}</script>` }));
      await page.route('https://photos.test/**', (route) => route.fulfill({ contentType: 'image/png', body: Buffer.from(PNG.split(',')[1], 'base64') }));
      await page.goto(`http://web.test/?${new URLSearchParams({ url, room, token: await tokenFor(room, 'Wanda') })}`);
      await page.waitForSelector('.editora-collab-presence__dot[data-status="connected"]', { state: 'attached' });
      return {
        page,
        peer: (method, ...args) => page.evaluate(([m, a]) => window.peer[m](...a), [method, args]),
        has: (test) => until(async () => bare(await page.evaluate(() => window.peer.html())), test, 'the web editor has'),
        /** The caret at `offset` of the text that begins with `text`. */
        caret: async (text, offset = 0) => {
          await page.evaluate(([t, at]) => {
            const content = document.querySelector('.editora-content');
            content.focus();
            const texts = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
            while (texts.nextNode()) if (texts.currentNode.data.startsWith(t)) return document.getSelection().collapse(texts.currentNode, at);
            throw new Error(`No text "${t}"`);
          }, [text, offset]);
          await wait(60);
        },
        at: (selector) => page.locator(`.editora-content ${selector}`).first(),
      };
    },
    close: async () => {
      for (const context of contexts.reverse()) await context.close();
    },
  };
}

/** Takes the network away from the phones of a check, as they all run in this process. */
const RealSocket = globalThis.WebSocket;
const cut = new Set();
const open = new Map();
globalThis.WebSocket = class extends RealSocket {
  constructor(address, protocols) {
    const room = new URL(address).pathname.slice(1);
    super(cut.has(room) ? 'ws://127.0.0.1:9' : address, protocols);
    open.set(room, [...(open.get(room) ?? []), this]);
  }
};
const network = {
  off: (room) => {
    cut.add(room);
    open.get(room)?.forEach((socket) => socket.close());
  },
  on: (room) => cut.delete(room),
};

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function caretOnEmptyLines(g, browser, tracked) {
  const ana = await (await g.phone('Ana', { browser, config: { html: '<p>One</p><p>Two</p>', ...(tracked && { trackChanges: { author: 'Ana', enabled: true } }) } })).joined();
  const ben = await (await g.phone('Ben', { browser })).joined();
  const off = () => ben.page.evaluate(() => {
    const caret = document.querySelector('.editora-collab-caret')?.getBoundingClientRect();
    const line = [...document.querySelectorAll('.editora-content :is(p, li)')].find((block) => !block.textContent.trim() && !block.querySelector('p'));
    const box = line?.getBoundingClientRect();
    return caret && box ? [caret.top - box.top, caret.left - box.left, box.bottom - caret.bottom].map(Math.round) : null;
  });
  const beside = (at) => at && at[0] > -4 && at[0] < 24 && at[1] >= 0 && at[1] < 60 && at[2] > -6;
  await ana.caret('One', 3);
  await ana.page.keyboard.press('Enter');
  await until(off, beside, 'the caret on an empty line is');
  for (const command of ['bulletList', 'checklist']) {
    await ana.run(command);
    await until(off, beside, `the caret in an empty ${command} is`);
  }
}

/** A phone keyboard is in the middle of a word, `from`..`to` of its line or a new one, when `others` write. */
async function wordMeetsOthers(g, tracked, [from, to, steps], others) {
  const options = tracked ? { trackChanges: { author: 'Ana', enabled: true } } : {};
  const ana = await (await g.phone('Ana', { config: { html: '<h2>Title</h2><p>First line</p><ul><li>Some words here</li></ul><p>Last line</p>', ...options } })).joined();
  const web = await g.web();
  await web.has((html) => html.includes('Last line'));
  const keyboard = await ana.page.context().newCDPSession(ana.page);
  const compose = (text) => keyboard.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  await ana.caret('Some', from, to);
  for (const text of steps) await compose(text);
  for (const [line, offset, text] of others) {
    await web.caret(line, offset);
    await web.page.keyboard.type(text);
  }
  await wait(400);
  await compose(`${steps.at(-1)}!`);
  await keyboard.send('Input.insertText', { text: `${steps.at(-1)}!` });
  await wait(400);
  const read = (html) => html.replace(/<span data-track-change="(insert|delete)">(.*?)<\/span>/g, (_, kind, text) => (kind === 'insert' ? `[+${text}]` : `[-${text}]`));
  const tidy = (html) => read(html.replace(/ (?!data-track-change=)[\w-]+="[^"]*"/g, '').replace(/&nbsp;|\u00a0/g, ' '));
  const mine = tidy(await ana.editor.getHTML());
  await until(async () => tidy(await web.peer('html')), mine, 'both have the same');
  return mine;
}
const WORDS = { 'a new word': [15, 15, [' m', ' mo', ' more']], 'a word that was there': [5, 10, ['words', 'wor', 'work']] };
const OTHERS = {
  'above it': [[['Title', 5, ' today']], (line) => `<h2>Title today</h2><p>First line</p><ul><li>${line}</li></ul><p>Last line</p>`],
  'around it': [[['First', 5, ' new'], ['Last', 4, ' new']], (line) => `<h2>Title</h2><p>First new line</p><ul><li>${line}</li></ul><p>Last new line</p>`],
  'in the same line': [[['Some', 4, ' few']], (line) => `<h2>Title</h2><p>First line</p><ul><li>${line.replace('Some', 'Some few')}</li></ul><p>Last line</p>`],
};
const checks = {
  async 'two phones write in one document, and each undoes what is their own'(g) {
    const ana = await (await g.phone('Ana', { config: { html: '<p>One</p><p>Two</p>' } })).joined();
    const ben = await (await g.phone('Ben', { browser: 'webkit', config: { html: '<p>Not this</p>' } })).joined();
    await ben.has('<p>One</p><p>Two</p>');
    await ana.caret('One', 3);
    await ana.type(' more');
    await ben.caret('Two', 3);
    await ben.type(' too');
    await ana.has('<p>One more</p><p>Two too</p>');
    await ben.has('<p>One more</p><p>Two too</p>');
    await until(() => ana.editor.collaboration.getState().people.map(({ name }) => name).join(), 'Ben', 'with Ana is');
    await ana.run('undo');
    await ana.has('<p>One</p><p>Two too</p>');
    await ben.has('<p>One</p><p>Two too</p>');
    await ana.run('redo');
    await ana.has('<p>One more</p><p>Two too</p>');
    await ben.has('<p>One more</p><p>Two too</p>');
    await ben.page.keyboard.press('Control+z');
    await ana.has('<p>One more</p><p>Two</p>');
    ben.leave();
    await until(() => ana.editor.collaboration.getState().people.length, 0, 'people with Ana:');
  },
  'shows the caret of someone on an empty line there': (g) => caretOnEmptyLines(g, 'chromium', false),
  'shows the caret of someone on an empty line they suggest': (g) => caretOnEmptyLines(g, 'webkit', true),
  async 'each command is a step of its own for Undo'(g) {
    const ana = await (await g.phone('Ana', { config: { html: '<p>One</p>' } })).joined();
    const ben = await (await g.phone('Ben')).joined();
    await ana.caret('One', 3);
    await ana.page.keyboard.type(' x');
    ana.editor.run('heading2');
    ana.editor.run('blockquote');
    await ben.has((html) => /blockquote/.test(html) && /One x/.test(html));
    await ana.run('undo');
    await ben.has('<h2>One x</h2>');
    await ana.run('undo');
    await ben.has('<p>One x</p>');
    await ana.run('undo');
    await ben.has('<p>One</p>');
  },
  async 'writes with the web editor, formatting and lists too'(g) {
    const web = await g.web();
    await web.at('p').click();
    await web.page.keyboard.type('From the web');
    const ana = await (await g.phone('Ana', { browser: 'webkit' })).joined();
    await ana.has('<p>From the web</p>');
    await ana.caret('From', 0, 4);
    await ana.run('bold');
    await web.has('<p><b>From</b> the web</p>');
    await ana.caret(' the web', 8);
    await ana.page.keyboard.press('Enter');
    await ana.type('Next');
    await web.has('<p><b>From</b> the web</p><p>Next</p>');
    await ana.run('bulletList');
    await web.has((html) => /<ul>.*Next.*<\/ul>/.test(html));
    await web.caret('From');
    await web.page.keyboard.type('Hi! ');
    await ana.shows((text) => /^Hi! From the web\|Next$/.test(text));
    await until(() => web.page.locator('.editora-collab-presence__avatar').getAttribute('title'), 'Ana', 'the web editor shows');
    await until(() => ana.page.locator('.editora-collab-caret__label').textContent(), 'Wanda', 'the phone shows the caret of');
  },
  async 'shares the width of a column while others write in the table'(g) {
    const cells = (line) => `<tr>${line.map((text) => `<td><p>${text}</p></td>`).join('')}</tr>`;
    const ana = await (await g.phone('Ana', { config: { html: `<table class="rte-table"><tbody>${cells(['Day', 'Plan'])}${cells(['Sat', 'Boat'])}</tbody></table><p>End</p>` } })).joined();
    const ben = await (await g.phone('Ben', { browser: 'webkit' })).joined();
    const web = await g.web();
    await ben.caret('Boat', 4);
    await ana.caret('Day', 3);
    const { x, y } = await ana.page.locator('.table-handle-column').boundingBox();
    await ana.page.mouse.move(x + 22, y + 30);
    await ana.page.mouse.down();
    await ana.page.mouse.move(x + 62, y + 30);
    await ben.type(' trip');
    // A finger that rests on its way still makes one step for Undo.
    await wait(700);
    await ana.page.mouse.move(x + 82, y + 30);
    await wait(700);
    await ana.page.mouse.move(x + 102, y + 30, { steps: 4 });
    await ana.page.mouse.up();
    const first = (html) => [...html.matchAll(/<tr[^>]*><td[^>]*?width: (\d+)px/g)].map(([, width]) => width);
    const wide = (html) => first(html).length === 2 && new Set(first(html)).size === 1 && Number(first(html)[0]) > 120 && /Boat trip/.test(html);
    const all = async (test, what) => {
      for (const [name, read] of [['Ana', () => ana.editor.getHTML()], ['Ben', () => ben.editor.getHTML()], ['the web editor', () => web.page.evaluate(() => window.peer.html())]]) await until(read, test, `${name} ${what}`);
    };
    await all(wide, 'has the width');
    // Undo takes back the width, and not what the other wrote.
    ana.editor.run('undo');
    await all((html) => !first(html).length && /Boat trip/.test(html), 'has it no more');
  },
  async 'cannot be changed before the document is there, nor by a viewer'(g) {
    network.off(g.room);
    const ana = await g.phone('Ana', { config: { html: '<p>Mine</p>' } });
    await ana.page.waitForSelector('.editora-content');
    await wait(300);
    assert.equal(ana.status(), 'connecting');
    assert.equal(await ana.page.evaluate(() => document.querySelector('.editora-content').contentEditable), 'false');
    network.on(g.room);
    await ana.joined();
    const vic = await (await g.phone('Vic', { role: 'viewer', comments: {} })).joined();
    await vic.has('<p>Mine</p>');
    vic.editor.run('bold');
    vic.editor.run('insertTable', { rows: 2, columns: 2 });
    vic.editor.run('undo');
    await wait(200);
    await ana.caret('Mine', 4);
    await ana.type('!');
    await vic.has('<p>Mine!</p>');
    assert.equal(vic.editor.collaboration.getState().role, 'viewer');
    assert.equal(vic.editor.comments.canWrite(), false);
    assert.equal(vic.editor.getState().editable, false);
    assert.deepEqual(vic.reported, []);
  },
  async 'writes on without a connection, also after the system has ended the page'(g) {
    const kept = [];
    const storage = { load: () => null, save: (_room, state) => void kept.push(state) };
    const ana = await (await g.phone('Ana', { browser: 'webkit', config: { html: '<p>One</p><p>Two</p>' }, collaboration: { storage } })).joined();
    const web = await g.web();
    await web.has('<p>One</p><p>Two</p>');
    network.off(g.room);
    await until(ana.status, 'offline', 'Ana is');
    await ana.caret('One', 3);
    await ana.type(' offline');
    await web.caret('Two', 3);
    await web.page.keyboard.type(' meanwhile');
    await until(() => !!kept.at(-1), true, 'something is kept');
    await wait(300);
    await ana.restart();
    await until(ana.status, 'offline', 'after the restart Ana is');
    await ana.has('<p>One offline</p><p>Two</p>');
    await ana.caret('One', 11);
    await ana.type(' again');
    await wait(400);
    network.on(g.room);
    await ana.has('<p>One offline again</p><p>Two meanwhile</p>');
    await web.has('<p>One offline again</p><p>Two meanwhile</p>');
    await until(() => kept.at(-1), null, 'nothing more to keep:');
  },
  async 'sends what the app kept from the last time it was open'(g) {
    let kept = null;
    const storage = { load: async () => kept, save: (_room, state) => void (kept = state) };
    const ana = await (await g.phone('Ana', { config: { html: '<p>One</p>' }, collaboration: { storage } })).joined();
    const web = await g.web();
    network.off(g.room);
    await until(ana.status, 'offline', 'Ana is');
    await ana.caret('One', 3);
    await ana.type(' kept');
    await wait(500);
    ana.leave();
    network.on(g.room);
    await web.has('<p>One</p>');
    const again = await (await g.phone('Ana', { collaboration: { storage } })).joined();
    await again.has('<p>One kept</p>');
    await web.has('<p>One kept</p>');
  },
  async 'shows what was not sent when the app is opened without a connection, and lets the user write on'(g) {
    let kept = null;
    let online = true;
    let role = 'editor';
    const storage = { load: async () => kept, save: (_room, state) => void (kept = state) };
    const token = async () => {
      if (!online) throw new Error('No connection');
      return tokenFor(g.room, 'Ana', role);
    };
    const ana = await (await g.phone('Ana', { config: { html: '<p>One</p>' }, collaboration: { storage, token } })).joined();
    const web = await g.web();
    network.off(g.room);
    online = false;
    await until(ana.status, 'offline', 'Ana is');
    await ana.caret('One', 3);
    await ana.type(' kept');
    await wait(500);
    ana.leave();
    const again = await g.phone('Ana', { config: { html: '<p>One</p>' }, collaboration: { storage, token } });
    await until(again.status, 'offline', 'opened again, Ana is');
    await again.has('<p>One kept</p>');
    await again.caret('One kept', 8);
    await again.type(' and more');
    await wait(400);
    online = true;
    network.on(g.room);
    await web.has('<p>One kept and more</p>');
    await until(again.status, 'connected', 'at the end Ana is');
    await until(() => kept, null, 'nothing more to keep:');
    // By the next time, this user may only read.
    network.off(g.room);
    online = false;
    await until(again.status, 'offline', 'Ana is');
    await again.caret('One kept and more', 17);
    await again.type('!');
    await wait(400);
    again.leave();
    role = 'viewer';
    const reader = await g.phone('Ana', { collaboration: { storage, token } });
    await until(reader.status, 'offline', 'Ana is');
    online = true;
    network.on(g.room);
    await until(() => reader.editor.collaboration.getState().role, 'viewer', 'the role is');
    await until(() => reader.editor.getState().editable, false, 'the text can be changed:');
    await web.has('<p>One kept and more</p>');
  },
  ...Object.fromEntries([true, false].flatMap((tracked) => Object.entries(WORDS).flatMap(([what, word]) => Object.entries(OTHERS).map(([where, [others, whole]]) => [
    `${what} on a phone keyboard, ${tracked ? 'suggested' : 'written'}, while another writes ${where}`,
    async (g) => {
      const isNew = word[0] === word[1];
      // Of a word that was there, only the letters that changed are a suggestion.
      const changed = isNew ? (tracked ? '[+ more!]' : ' more!') : tracked ? 'wor[-ds][+k!]' : 'work!';
      const said = await wordMeetsOthers(g, tracked, word, others);
      assert.equal(said, whole(isNew ? `Some words here${changed}` : `Some ${changed} here`));
    },
  ])))),
  async 'gets a new token when one has expired, and stops when that is refused too'(g) {
    let asked = 0;
    const token = async () => (asked++ ? tokenFor(g.room, 'Ana') : tokenFor(g.room, 'Ana', 'editor', -60));
    const ana = await (await g.phone('Ana', { collaboration: { token } })).joined();
    assert.equal(asked, 2);
    assert.deepEqual(ana.reported, []);
    let tries = 0;
    let works = false;
    const bad = async () => (tries++, works ? tokenFor(g.room, 'Ben') : tokenFor(g.room, 'Ben', 'editor', -60));
    const ben = await g.phone('Ben', { collaboration: { token: bad } });
    await until(ben.status, 'stopped', 'Ben is');
    assert.equal(ben.editor.collaboration.getState().problem, 'token');
    assert.equal(tries, 2);
    await wait(500);
    assert.equal(tries, 2);
    works = true;
    ben.editor.collaboration.reconnect();
    await ben.joined();
  },
  async 'stops at a room the token is not for'(g) {
    const ana = await g.phone('Ana', { collaboration: { token: await tokenFor('another', 'Ana') } });
    await until(ana.status, 'stopped', 'Ana is');
    assert.equal(ana.editor.collaboration.getState().problem, 'forbidden');
    assert.equal(ana.editor.getState().editable, false);
  },
  async 'a reviewer suggests, and an editor accepts'(g) {
    const ana = await (await g.phone('Ana', { config: { html: '<p>One two</p>', trackChanges: { author: 'Ana' } } })).joined();
    const rio = await (await g.phone('Rio', { browser: 'webkit', role: 'reviewer', config: { trackChanges: { author: 'Rio', role: 'reviewer' } } })).joined();
    await rio.has('<p>One two</p>');
    await rio.caret('One', 7);
    await rio.type(' three');
    await ana.has('<p>One two<span> three</span></p>');
    await until(() => ana.editor.getState().changeCount, 1, 'suggestions:');
    await ana.run('acceptAllChanges');
    await rio.has('<p>One two three</p>');
    assert.deepEqual([...ana.reported, ...rio.reported], []);
    // One whose editor does not track changes may not write: the server would throw it away.
    const una = await g.phone('Una', { role: 'reviewer' });
    await until(una.status, 'connected', 'Una is');
    await una.has('<p>One two three</p>');
    await wait(100);
    assert.equal(una.editor.getState().editable, false);
    assert.equal(una.reported.length, 1);
  },
  async 'a photo that is uploading is only there for the one who adds it'(g) {
    const ana = await (await g.phone('Ana', { config: { html: '<p>One</p><p>Two</p>' } })).joined();
    const ben = await (await g.phone('Ben', { browser: 'webkit' })).joined();
    let stored;
    ana.editor.setImages({ pick: async () => null, upload: () => new Promise((done) => (stored = done)) });
    await ana.caret('One', 3);
    ana.editor.addPickedImages([{ uri: PNG, width: 1, height: 1 }]);
    await until(() => ana.editor.getState().uploading, 1, 'uploading:');
    await ben.caret('One', 3);
    await ben.type('!');
    await ana.has('<p>One!</p><p>Two</p>');
    assert.equal(await ana.page.locator('[data-rte-media-pending]').count(), 1);
    assert.equal(await ben.page.locator('.editora-content figure').count(), 0);
    stored('https://photos.test/a.png');
    await ben.has((html) => /^<p>One!<\/p><figure.*a\.png.*<\/figure><p>Two<\/p>$/.test(html));
    await ana.has((html) => /^<p>One!<\/p><figure.*a\.png.*<\/figure><p>Two<\/p>$/.test(html));
    ana.editor.setImages(undefined);
  },
  async 'leaves the caption for the web editor to write in'(g) {
    const web = await g.web();
    const ana = await (await g.phone('Ana', { browser: 'webkit' })).joined();
    ana.editor.run('insertImage', { url: 'https://photos.test/a.png', alt: 'cat', caption: 'A cat' });
    await web.page.waitForSelector('.editora-content figcaption');
    await wait(300);
    assert.notEqual(await web.at('figcaption').getAttribute('contenteditable'), 'false');
    await web.caret('A cat', 5);
    await web.page.keyboard.type(' sleeps');
    await ana.has((html) => html.includes('A cat sleeps'));
    // Here it is written from the toolbar.
    const { x, y } = await ana.page.locator('figcaption').boundingBox();
    await ana.page.touchscreen.tap(x + 5, y + 5);
    await until(() => ana.editor.getState().image?.caption, 'A cat sleeps', 'the caption is');
    await ana.run('updateImage', { caption: 'A dog' });
    await web.has((html) => html.includes('A dog'));
  },
  async 'keeps the text still, and the caret in its place, while others write above'(g) {
    const lines = Array.from({ length: 60 }, (_, i) => `<p>Line ${i}.</p>`).join('');
    for (const browser of ['chromium', 'webkit']) {
      const reader = await (await g.phone(browser, { browser, config: { html: lines } })).joined();
      await reader.page.evaluate(() => window.scrollTo(0, 900));
      await wait(150);
      const top = () => reader.page.evaluate(() => [...document.querySelectorAll('.editora-content p')].find((p) => p.textContent === 'Line 40.').getBoundingClientRect().top);
      const before = await top();
      const web = await g.web();
      await web.at('p').click();
      for (let i = 0; i < 4; i += 1) await web.page.keyboard.press('Enter');
      await until(() => reader.page.locator('.editora-content p').count(), (count) => count >= 64);
      await wait(200);
      assert.ok(Math.abs((await top()) - before) < 2, `${browser}: from ${before} to ${await top()}`);
      // The focus is in a field of the app: the text has no caret that the browser would keep.
      await reader.caret('Line 40', 8);
      await reader.page.evaluate(() => document.querySelector('.editora-content').blur());
      await web.caret('Line 40.');
      await web.page.keyboard.type('The ');
      await reader.shows((text) => text.includes('The Line 40.'));
      reader.editor.focus();
      await wait(150);
      await reader.type('X');
      await reader.shows((text) => text.includes('The Line 40.X'));
      await reader.page.keyboard.press('Backspace');
      await web.page.locator('.editora-content p', { hasText: /The Line 40/ }).evaluate((p) => (p.textContent = 'Line 40.'));
      await web.page.evaluate(() => [...document.querySelectorAll('.editora-content p')].filter((p) => !p.textContent).forEach((p) => p.remove()));
      await reader.shows((text) => /\|Line 40\.\|/.test(text));
      reader.leave();
      await web.page.close();
    }
  },
  async 'a ticked item of someone else stays ticked'(g) {
    const items = '<ul data-type="checklist"><li data-type="checklist-item" data-checked="true"><p>Milk</p></li><li data-type="checklist-item" data-checked="true"><p>Eggs</p></li></ul>';
    const ana = await (await g.phone('Ana', { config: { html: '<ul data-type="checklist"><li data-type="checklist-item" data-checked="true"><p>Milk</p></li></ul>' } })).joined();
    const ben = await (await g.phone('Ben')).joined();
    await ben.shows('Milk');
    await ana.page.evaluate((html) => (document.querySelector('.editora-content').innerHTML = html), items);
    await ben.shows('Milk|Eggs');
    await wait(150);
    assert.equal(await ben.page.locator('[data-checked="true"]').count(), 2);
    assert.equal(await ana.page.locator('[data-checked="true"]').count(), 2);
    await ben.page.locator('.editora-content li', { hasText: 'Eggs' }).evaluate((li) => li.scrollIntoView());
    const { x, y } = await ben.page.locator('.editora-content li', { hasText: 'Eggs' }).boundingBox();
    await ben.page.touchscreen.tap(x + 10, y + 12);
    await until(() => ana.page.locator('[data-checked="true"]').count(), 1, 'ticked for Ana:');
  },
  async 'two change a comment at the same moment'(g) {
    const web = await g.web();
    await web.at('p').click();
    await web.page.keyboard.type('Hello world');
    await web.page.evaluate(() => void window.peer.share());
    const ana = await (await g.phone('Ana', { comments: {} })).joined();
    const ben = await (await g.phone('Ben', { browser: 'webkit', comments: {} })).joined();
    const { comments } = ana.editor;
    const threads = (of) => of.map(({ text, replies, resolved }) => [text, ...replies.map((reply) => reply.text).sort(), resolved ? 'resolved' : ''].join('/')).join(' ');
    const all = async (test) => {
      await until(() => threads(comments.getVisible()), test, 'Ana reads');
      await until(() => threads(ben.editor.comments.getVisible()), test, 'Ben reads');
      await until(async () => threads(await web.peer('threads')), test, 'the web editor has');
    };
    await ana.shows('Hello world');
    await ana.caret('Hello', 0, 5);
    comments.start();
    await until(() => comments.getPanel()?.quote, 'Hello', 'a comment on');
    comments.post('Why?');
    await all('Why?/');
    const [{ id }] = comments.getVisible();
    // Both reply.
    let release = ana.hold();
    await web.peer('reply', id, 'From Wanda');
    await wait(200);
    comments.reply(id, 'From Ana');
    await wait(200);
    release();
    await all('Why?/From Ana/From Wanda/');
    // One resolves it while the other replies.
    release = ana.hold();
    await web.peer('reply', id, 'More');
    await wait(200);
    comments.resolve(id);
    await wait(200);
    release();
    await all('Why?/From Ana/From Wanda/More/resolved');
    // It is deleted while someone changes it, and Undo brings all of it back.
    release = ana.hold();
    ben.editor.comments.reopen(id);
    await wait(200);
    comments.delete(id);
    await wait(200);
    release();
    await all('');
    await ana.run('undo');
    await all((text) => /^Why\?\/From Ana\/From Wanda\/More\//.test(text));
    // A note has no text that could go.
    comments.startNote();
    comments.post('Note');
    await until(() => threads(ben.editor.comments.getVisible()), (text) => text.endsWith(' Note/'), 'Ben reads');
    const note = comments.getVisible().at(-1).id;
    release = ana.hold();
    ben.editor.comments.reply(note, 'Late');
    await wait(200);
    comments.delete(note);
    await wait(200);
    release();
    await all((text) => text.startsWith('Why?/') && !text.includes('Note'));
    // Deleted there, changed here.
    release = ana.hold();
    await web.peer('remove', id);
    await wait(200);
    comments.reply(id, 'Too late');
    await wait(200);
    release();
    await all('');
  },
  async 'comments are shared, with the web editor too'(g) {
    const web = await g.web();
    await web.at('p').click();
    await web.page.keyboard.type('Hello world');
    await web.page.evaluate(() => void window.peer.share());
    const ana = await (await g.phone('Ana', { comments: {} })).joined();
    const ben = await (await g.phone('Ben', { browser: 'webkit', comments: {} })).joined();
    const seen = (phone) => phone.editor.comments.getVisible().map(({ text, replies, resolved, resolvedBy }) => [text, ...replies.map((reply) => reply.text), resolved ? `resolved by ${resolvedBy?.name}` : ''].join('/')).join(' ');
    await ana.shows('Hello world');
    await ana.caret('Hello', 0, 5);
    ana.editor.comments.start();
    await until(() => ana.editor.comments.getPanel()?.quote, 'Hello', 'a comment on');
    ana.editor.comments.post('Why?');
    await until(() => seen(ben), 'Why?/', 'Ben reads');
    const [{ id }] = ben.editor.comments.getVisible();
    ben.editor.comments.reply(id, 'Because');
    await until(() => seen(ana), 'Why?/Because/', 'Ana reads');
    await until(() => web.peer('threads').then((threads) => threads[0]?.replies.length), 1, 'replies in the web editor:');
    await web.peer('reply', id, 'Indeed');
    await until(() => seen(ana), 'Why?/Because/Indeed/', 'Ana reads');
    await web.peer('resolve', id);
    await until(() => seen(ana), 'Why?/Because/Indeed/resolved by Wanda', 'Ana reads');
    await until(() => seen(ben), 'Why?/Because/Indeed/resolved by Wanda', 'Ben reads');
    ben.editor.comments.reopen(id);
    await until(() => web.peer('threads').then((threads) => threads[0]?.resolved), false, 'resolved in the web editor:');
    ana.editor.comments.delete(id);
    await until(() => seen(ben), '', 'Ben reads');
    await until(() => web.peer('threads').then((threads) => threads.length), 0, 'comments in the web editor:');
    await ben.has('<p>Hello world</p>');
    // Undo brings it back for everyone, with all that was said.
    await ana.run('undo');
    await until(() => seen(ben), 'Why?/Because/Indeed/', 'Ben reads');
    ben.editor.comments.startNote();
    ben.editor.comments.post('About all of it');
    await until(() => seen(ana), 'Why?/Because/Indeed/ About all of it/', 'Ana reads');
    // Someone who comes later finds them all.
    const cat = await (await g.phone('Cat', { comments: {} })).joined();
    await until(() => seen(cat), 'Why?/Because/Indeed/ About all of it/', 'Cat reads');
  },
  async 'replaces the text for everyone, unless someone has changed it since'(g) {
    const ana = await (await g.phone('Ana', { config: { html: '<p>The boler</p><p>was drity</p><p>End</p>' } })).joined();
    const ben = await (await g.phone('Ben', { browser: 'webkit' })).joined();
    const vic = await (await g.phone('Vic', { role: 'viewer' })).joined();
    await ben.shows('The boler|was drity|End');
    const from = await ana.editor.getHTML();
    await ben.caret('End', 3);
    await ben.type('!');
    await ana.has((html) => html.includes('End!'));
    assert.equal(await ana.editor.replaceHTML('<p>Too late</p>', { from }), false);
    assert.equal(await vic.editor.replaceHTML('<p>Not mine</p>'), false);
    assert.equal(await ana.editor.replaceHTML('<h2>Report</h2><p>The boiler</p><p>was dirty</p><p>End!</p>', { from: await ana.editor.getHTML() }), true);
    await ben.shows('Report|The boiler|was dirty|End!');
    await ben.caret('End!', 4);
    await ben.type('?');
    await ana.has((html) => html.includes('End!?'));
    ana.editor.run('undo');
    await ben.shows('The boler|was drity|End!?');
    await ana.shows('The boler|was drity|End!?');
  },
  async 'another room has nothing of the one before'(g) {
    const ana = await (await g.phone('Ana', { config: { html: '<p>First</p>' }, comments: {} })).joined();
    const ben = await (await g.phone('Ben')).joined();
    await ben.has('<p>First</p>');
    ana.editor.comments.startNote();
    ana.editor.comments.post('On the first');
    const second = `${g.room}-second`;
    ana.editor.setCollaboration({ url, room: second, token: () => tokenFor(second, 'Ana') });
    assert.equal(ana.status(), 'connecting');
    await ana.joined();
    await ana.has('');
    assert.deepEqual(ana.editor.comments.getAll(), []);
    await ana.page.evaluate(() => document.querySelector('.editora-content').focus());
    await ana.type('Second');
    await ana.has('<p>Second</p>');
    await wait(200);
    await ben.has('<p>First</p>');
    ana.editor.setHTML('<p>Gone</p>');
    assert.equal(ana.reported.length, 1);
    await ana.has('<p>Second</p>');
    // Without the others, it is a document like any other.
    ana.editor.setCollaboration(undefined);
    await wait(200);
    assert.equal(ana.editor.getState().editable, true);
    await ana.type('!');
    await ana.has('<p>Second!</p>');
    await ana.run('undo');
    await ana.has((html) => html !== '<p>Second!</p>');
  },
  async 'takes in what others write while a word is being composed'(g) {
    const ana = await (await g.phone('Ana', { config: { html: '<p>One</p><p>Two</p>' } })).joined();
    const ben = await (await g.phone('Ben')).joined();
    await ben.shows('One|Two');
    await ana.caret('One', 3);
    const keyboard = await ana.page.context().newCDPSession(ana.page);
    await keyboard.send('Input.imeSetComposition', { text: ' wo', selectionStart: 3, selectionEnd: 3 });
    await ben.caret('Two', 0);
    await ben.type('And ');
    await ben.caret('One', 0);
    await ben.type('No ');
    await ana.shows((text) => text.endsWith('And Two'));
    await keyboard.send('Input.imeSetComposition', { text: ' wor', selectionStart: 4, selectionEnd: 4 });
    await keyboard.send('Input.insertText', { text: ' word' });
    await ana.shows('No One word|And Two');
    await ben.shows('No One word|And Two');
  },
};

let failed = 0;
const browsers = Object.fromEntries(await Promise.all(['chromium', 'webkit'].map(async (name) => [name, await playwright[name].launch()])));
const list = Object.entries(checks).filter(([title]) => !only || title.includes(only));
const lane = async () => {
  for (let next = list.shift(); next; next = list.shift()) {
    const [title, check] = next;
    const g = group(browsers);
    try {
      await check(g);
      assert.deepEqual(g.errors, []);
      console.log(`ok   ${title}`);
    } catch (error) {
      failed += 1;
      console.log(`FAIL ${title}\n     ${error.stack.split('\n').filter((line) => !/node_modules|node:internal/.test(line)).slice(0, 7).join('\n     ')}${g.errors.length ? `\n     ${g.errors.slice(0, 3).join('\n     ')}` : ''}`);
    }
    await g.close().catch(() => {});
  }
};
await Promise.all([lane(), lane(), lane(), lane()]);
await Promise.all(Object.values(browsers).map((browser) => browser.close()));
await server.close?.();
process.exit(failed ? 1 : 0);
