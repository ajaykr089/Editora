// Drives the built page in Chromium (Android's engine) and WebKit (the iPhone's), standing in for the app.
// Usage: node scripts/check-page.mjs <path to playwright-core> [folder for pictures], after `npm run build:page`.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [, , playwrightAt = 'playwright-core', pictures, only = ''] = process.argv;
const playwright = createRequire(import.meta.url)(playwrightAt);
const read = (name) => new Function(`return ${readFileSync(join(root, 'src', name), 'utf8').match(/ = ([\s\S]*);\n$/)[1]}`)();
const html = read('pdfPage.generated.ts');
const files = { ...read('pdfFiles.generated.ts'), ...read('cjk.generated.ts') };
export const fixture = (name) => readFileSync(join(root, '__tests__/fixtures', name));
const LOOK = { background: '#e5e7eb', isDark: false, maxZoom: 5, insets: { top: 0, bottom: 0 } };

/** What went wrong inside each page, to say when it is not drawn. */
const problems = new WeakMap();
async function openPage(context, bytes, options = {}, before) {
  const page = await context.newPage();
  if (before) await page.addInitScript(before);
  const said = [];
  const errors = [];
  problems.set(page, errors);
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const requests = [];
  page.on('request', (request) => /^(blob:|data:|about:|http:\/\/preview\.test\/$)/.test(request.url()) || requests.push(request.url()));
  const send = (message) => page.evaluate((text) => document.dispatchEvent(new MessageEvent('message', { data: text })), JSON.stringify(message));
  let sent = 0;
  const PART = 90000; // Divisible by three, so that the parts are whole.
  await page.exposeFunction('__say', async (text) => {
    const message = JSON.parse(text);
    said.push(message);
    if (message.type === 'more') {
      const part = bytes.subarray(sent, (sent += PART));
      await send({ type: 'part', data: part.toString('base64'), isLast: sent >= bytes.length });
    }
    if (message.type === 'resource') await send({ type: 'resource', id: message.id, data: files[message.name] ?? null });
  });
  await page.addInitScript(() => (window.ReactNativeWebView = { postMessage: (text) => window.__say(text) }));
  await page.route('http://preview.test/', (route) => route.fulfill({ contentType: 'text/html', body: html }));
  await page.goto('http://preview.test/');
  const wait = async (type, test = () => true) => {
    const end = Date.now() + 10000;
    for (;;) {
      const found = said.findLast((message) => message.type === type && test(message));
      if (found) return found;
      if (Date.now() > end) throw new Error(`No "${type}": ${JSON.stringify(said.filter((message) => message.type !== 'open').slice(-8)).slice(0, 900)} ${errors}`);
      await new Promise((next) => setTimeout(next, 25));
    }
  };
  await wait('ready');
  await send({ type: 'open', length: bytes.length, page: 1, fit: 'width', look: LOOK, ...options });
  return { page, said, errors, requests, send, wait, clear: () => (said.length = 0) };
}
/** The colors a page shows, once there is more than one: then something is drawn. Every pixel counts, as a page can hold a few small letters. */
const drawn = (page, number) => page.waitForFunction((n) => {
  const canvas = document.querySelector(`.page[data-page-number="${n}"] canvas`);
  if (!canvas?.width) return false;
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  const colors = new Set();
  for (let at = 0; at < data.length; at += 4) colors.add(((data[at] >> 5) << 6) | ((data[at + 1] >> 5) << 3) | (data[at + 2] >> 5));
  return colors.size > 1 && [...colors].map((color) => `${color >> 6},${(color >> 3) & 7},${color & 7}`).join(' ');
}, number, { timeout: 10000 }).then((handle) => handle.jsonValue(), async (error) => {
  // Says whether the page was never drawn, is still blank, or does not answer at all.
  const state = await Promise.race([new Promise((next) => setTimeout(next, 2000, 'the page does not answer')), page.evaluate((n) => {
    const view = document.querySelector(`.page[data-page-number="${n}"]`);
    const canvas = view?.querySelector('canvas');
    return { visibility: document.visibilityState, page: view?.className, layers: [...(view?.children ?? [])].map((node) => node.className), canvas: canvas && [canvas.width, canvas.height, canvas.hidden] };
  }, number).catch(String)]);
  throw new Error(`Page ${number} was not drawn: ${JSON.stringify(state)} ${problems.get(page) ?? ''}\n${error.stack}`);
});
const picture = async (page, name) => pictures && writeFileSync(join(pictures, `${name}.png`), await page.screenshot());

const checks = {
  async 'opens, shows its contents, goes to pages'(open, name) {
    const { page, send, wait, errors, requests, clear } = await open(fixture('guide.pdf'));
    const { pages, title, author, outline } = await wait('open');
    assert.deepEqual([pages, title, author], [8, 'Field guide', 'Priya']);
    assert.deepEqual(outline.slice(0, 3), [{ title: 'Chapter 1', level: 0, page: 1 }, { title: 'Section 1', level: 1, page: 2 }, { title: 'Chapter 2', level: 0, page: 3 }]);
    await drawn(page, 1);
    await picture(page, `${name}-guide`);
    clear();
    await send({ type: 'go', page: 5 });
    await wait('page', (message) => message.page === 5);
    await drawn(page, 5);
    await send({ type: 'outline', index: 1 });
    await wait('page', (message) => message.page === 2);
    await send({ type: 'go', page: 99 });
    await wait('page', (message) => message.page === 8);
    // The text to select comes after the drawing.
    await page.waitForFunction(() => document.querySelector('.textLayer')?.textContent.length > 100, null, { timeout: 10000 });
    assert.deepEqual([errors, requests], [[], []]);
  },
  async 'links'(open) {
    const { page, said, wait, clear } = await open(fixture('guide.pdf'));
    await wait('open');
    const links = page.locator('.page[data-page-number="1"] .annotationLayer a');
    await links.nth(1).waitFor();
    await links.nth(0).evaluate((node) => node.click());
    assert.equal((await wait('link')).url, 'https://example.com/birds?a=1&b=2');
    clear();
    await links.nth(1).evaluate((node) => node.click());
    await wait('page', (message) => message.page === 5);
    assert.ok(!said.some(({ type }) => type === 'link'));
  },
  async 'search'(open, name) {
    const { page, send, wait, clear } = await open(fixture('guide.pdf'));
    await wait('open');
    const look = { matchCase: false, wholeWords: false };
    await send({ type: 'search', text: 'kingfisher', ...look });
    await wait('matches', ({ current, total, isDone }) => isDone && current === 1 && total === 3);
    await wait('page', (message) => message.page === 3);
    await page.locator('.highlight.selected').first().waitFor();
    await page.waitForFunction(() => { const { top, bottom } = document.querySelector('.highlight.selected').getBoundingClientRect(); return top > 200 && bottom < innerHeight - 200; });
    await picture(page, `${name}-search`);
    clear();
    await send({ type: 'match', step: 1 });
    await wait('page', (message) => message.page === 7);
    await wait('matches', ({ current }) => current === 2);
    await send({ type: 'match', step: -1 });
    await wait('matches', ({ current }) => current === 1);
    clear();
    await send({ type: 'search', text: 'kingfisher', matchCase: true, wholeWords: false });
    await wait('matches', ({ total, isDone }) => isDone && total === 1);
    await send({ type: 'search', text: 'pelican', ...look });
    await wait('matches', ({ total, isDone }) => isDone && total === 0);
    await send({ type: 'search', text: '', ...look });
    await page.waitForFunction(() => !document.querySelector('.highlight'));
  },
  async 'zoom'(open) {
    const { page, send, wait } = await open(fixture('guide.pdf'));
    await wait('open');
    await wait('zoom', ({ zoom }) => zoom === 1);
    await send({ type: 'zoom', to: 2 });
    await wait('zoom', ({ zoom }) => Math.abs(zoom - 2) < 0.03);
    await send({ type: 'zoom', by: 100 });
    await wait('zoom', ({ zoom }) => Math.abs(zoom - 5) < 0.05);
    await send({ type: 'zoom', to: 'page' });
    const whole = await page.evaluate(() => document.querySelector('.page').getBoundingClientRect().height <= innerHeight);
    assert.ok(whole);
    await send({ type: 'zoom', to: 'width' });
    await wait('zoom', ({ zoom }) => zoom === 1);
    await page.setViewportSize({ width: 800, height: 390 });
    await page.waitForFunction(() => Math.abs(document.querySelector('.page').getBoundingClientRect().width - innerWidth) < 24);
    await wait('zoom', ({ zoom }) => zoom === 1);
  },
  async 'an older browser'(open, name) {
    // Such a browser drops a size it cannot read, and says so when it is asked.
    const { page, wait } = await open(fixture('guide.pdf'), {}, () => {
      const { supports } = CSS;
      CSS.supports = (...given) => !/round\(/.test(given.join()) && supports.apply(CSS, given);
      for (const key of ['width', 'height']) {
        const { get, set } = Object.getOwnPropertyDescriptor(CSSStyleDeclaration.prototype, key) ?? {};
        if (set) Object.defineProperty(CSSStyleDeclaration.prototype, key, { get, set(value) { if (!/round\(/.test(value)) set.call(this, value); } });
      }
    });
    await wait('open');
    await drawn(page, 1);
    const { width, height } = await page.evaluate(() => { const { width, height } = document.querySelector('.page').getBoundingClientRect(); return { width, height }; });
    assert.ok(width > 380 && Math.abs(height / width - 841.89 / 595.28) < 0.01, `${width} ${height}`);
    await picture(page, `${name}-older`);
  },
  async 'a page that takes long to draw'(open) {
    // The first letters take a while each. A copy from one canvas to another can get lost in WebKit, so there must be none.
    const { page, send, wait } = await open(fixture('guide.pdf'), {}, () => {
      const { drawImage, fillText } = CanvasRenderingContext2D.prototype;
      let slow = 60;
      CanvasRenderingContext2D.prototype.fillText = function (...given) {
        for (const until = performance.now() + (slow > 0 ? 25 : 0); performance.now() < until;);
        slow -= 1;
        return fillText.apply(this, given);
      };
      window.copies = 0;
      CanvasRenderingContext2D.prototype.drawImage = function (from, ...rest) {
        if (from instanceof HTMLCanvasElement) window.copies += 1;
        return drawImage.call(this, from, ...rest);
      };
      // The sign that the page is coming: when it is seen, and what is there then.
      window.signs = [];
      let began = 0;
      (function look() {
        const view = document.querySelector('.page[data-page-number="1"]');
        const isBusy = view?.classList.contains('loadingIcon');
        if (isBusy) began ||= performance.now();
        if (isBusy && getComputedStyle(view, '::before').opacity > 0) window.signs.push({ after: performance.now() - began, canvas: !!view.querySelector('canvas'), height: view.getBoundingClientRect().height });
        requestAnimationFrame(look);
      })();
    });
    await wait('open');
    await page.waitForFunction(() => window.signs.length > 0, null, { timeout: 10000 });
    await drawn(page, 1);
    await page.waitForFunction(() => document.querySelector('.page[data-page-number="1"] .annotationLayer a'), null, { timeout: 10000 });
    const { copies, signs, height, isGone } = await page.evaluate(() => {
      const view = document.querySelector('.page[data-page-number="1"]');
      return { copies: window.copies, signs: window.signs, height: view.getBoundingClientRect().height, isGone: getComputedStyle(view, '::before').content === 'none' };
    });
    assert.equal(copies, 0);
    assert.ok(signs[0].after > 400, `not for a page that is there at once: ${signs[0].after}`);
    assert.ok(signs.every((sign) => !sign.canvas && sign.height === height), 'only while nothing is there, and nothing moves');
    assert.ok(isGone);
    // Drawn again for another zoom, the page stays in front of it.
    await send({ type: 'zoom', to: 2 });
    await wait('zoom', ({ zoom }) => Math.abs(zoom - 2) < 0.03);
    assert.equal(await page.evaluate(() => { const box = document.getElementById('container').getBoundingClientRect(); return !!document.elementsFromPoint(box.width / 2, box.height / 2).find((node) => node.tagName === 'CANVAS'); }), true);
  },
  async 'a browser that is too old'(open, name, context) {
    // It stops at the first word of the page it does not know. The safety rules name the script by its content, so they are left out.
    const page = await context.newPage();
    const said = [];
    await page.exposeFunction('__say', (text) => said.push(JSON.parse(text)));
    await page.addInitScript(() => (window.ReactNativeWebView = { postMessage: (text) => window.__say(text) }));
    const scripts = [...html.matchAll(/<script>/g)];
    const last = scripts.at(-1).index + '<script>'.length;
    const old = `${html.slice(0, last)}let a = b ??? c;${html.slice(last)}`.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
    await page.route('http://preview.test/', (route) => route.fulfill({ contentType: 'text/html', body: old }));
    await page.goto('http://preview.test/');
    for (let tries = 0; !said.length && tries < 100; tries += 1) await page.waitForTimeout(20);
    assert.deepEqual(said.map(({ type, code }) => [type, code]), [['error', 'outdated']], name);
  },
  async 'fingers: pinch, double tap, tap'(open, name) {
    const { page, wait, said, clear } = await open(fixture('guide.pdf'));
    await wait('open');
    await page.locator('.page[data-page-number="1"] .textLayer span').nth(8).waitFor();
    if (name === 'chromium') {
      const cdp = await page.context().newCDPSession(page);
      const touch = (type, half) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: half ? [{ x: 100 - half, y: 200 - half, id: 0 }, { x: 100 + half, y: 200 + half, id: 1 }] : [] });
      const before = await page.evaluate(() => document.getElementById('container').scrollTop);
      await touch('touchStart', 20);
      for (let half = 24; half <= 60; half += 4) {
        await touch('touchMove', half);
        await page.waitForTimeout(40);
      }
      await touch('touchEnd');
      const { zoom } = await wait('zoom', (message) => message.zoom > 2.6).catch(() => said.filter(({ type }) => type === 'zoom').at(-1));
      assert.ok(Math.abs(zoom - 3) < 0.2, `three times as far apart is three times as large, not ${zoom}`);
      // What was between the fingers still is.
      const [left, top] = await page.evaluate(() => { const box = document.getElementById('container'); return [box.scrollLeft, box.scrollTop]; });
      assert.ok(Math.abs(left - 200) < 25 && Math.abs(top - (before + 400)) < 40, `${left} ${top}`);
      clear();
    }
    // Both taps are made inside the page, in one go: sent one by one, a slow machine puts them too far apart to be a double tap.
    const twice = () => page.evaluate(() => {
      for (const [x, y] of [[150, 300], [152, 301]]) {
        const target = document.elementFromPoint(x, y);
        // WebKit has no Touch constructor on every system, and Chromium has only that.
        const finger = document.createTouch
          ? document.createTouch(window, target, 0, x + scrollX, y + scrollY, x, y)
          : new Touch({ identifier: 0, target, clientX: x, clientY: y });
        const list = (...touches) => (document.createTouchList ? document.createTouchList(...touches) : touches);
        for (const type of ['touchstart', 'touchend']) {
          const held = type === 'touchstart' ? list(finger) : list();
          target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: held, targetTouches: held, changedTouches: list(finger) }));
        }
      }
    });
    if (name === 'chromium') { await twice(); await wait('zoom', ({ zoom }) => zoom === 1); }
    await page.waitForTimeout(400);
    await twice();
    await wait('zoom', ({ zoom }) => Math.abs(zoom - 2) < 0.05);
    await page.waitForTimeout(400);
    assert.ok(!said.some(({ type }) => type === 'tap'), 'a double tap is no tap');
    await page.touchscreen.tap(150, 300);
    await wait('tap');
  },
  async 'a password'(open) {
    const { page, send, wait, clear } = await open(fixture('locked.pdf'));
    assert.equal((await wait('password')).wasWrong, false);
    clear();
    await send({ type: 'password', value: 'crow' });
    assert.equal((await wait('password')).wasWrong, true);
    await send({ type: 'password', value: 'heron' });
    await wait('open');
    await drawn(page, 1);
    const known = await open(fixture('locked.pdf'), { password: 'heron' });
    await known.wait('open');
    assert.ok(!known.said.some(({ type }) => type === 'password'));
  },
  async 'letters and pictures that need more files'(open, name) {
    const japanese = await open(fixture('japanese.pdf'));
    await japanese.wait('open');
    await drawn(japanese.page, 1);
    assert.ok(japanese.said.some(({ kind }) => kind === 'cMapUrl') && japanese.said.some(({ kind }) => kind === 'standardFontDataUrl'));
    await japanese.page.locator('.textLayer span').first().waitFor({ state: 'attached' });
    assert.match(await japanese.page.evaluate(() => document.querySelector('.textLayer').textContent), /日本語の文書/);
    await picture(japanese.page, `${name}-japanese`);
    const scan = await open(fixture('scan.pdf'));
    await scan.wait('open');
    const colors = await drawn(scan.page, 1);
    assert.ok(/7,0,0/.test(colors) && /0,0,7/.test(colors), colors);
    const { width, height } = await scan.page.evaluate(() => document.querySelector('.page').getBoundingClientRect());
    assert.ok(height > width, 'the page is turned');
  },
  async 'a broken file'(open) {
    const { wait } = await open(fixture('broken.pdf'));
    assert.equal((await wait('error')).code, 'damaged');
    const empty = await open(Buffer.alloc(0));
    assert.equal((await empty.wait('error')).code, 'damaged');
  },
  async 'dark, and room for bars'(open, name) {
    const { page, send, wait } = await open(fixture('guide.pdf'), { look: { ...LOOK, isDark: true, background: '#111827', insets: { top: 60, bottom: 40 } } });
    await wait('open');
    await drawn(page, 1);
    assert.equal(await page.evaluate(() => document.querySelector('.page').getBoundingClientRect().top), 60);
    await picture(page, `${name}-dark`);
    await send({ type: 'look', look: LOOK });
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.page')).filter), 'none');
  },
};
let failures = 0;
await Promise.all(['chromium', 'webkit'].map(async (name) => {
  const browser = await playwright[name].launch();
  await Promise.all(Object.entries(checks).filter(([title]) => title.includes(only)).map(async ([title, check]) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    try {
      await check((...given) => openPage(context, ...given), name, context);
      console.log(`ok   ${name}: ${title}`);
    } catch (error) {
      failures += 1;
      console.log(`FAIL ${name}: ${title}\n     ${String(error.stack ?? error).split('\n').slice(0, 14).join('\n     ')}`);
    }
    await context.close();
  }))
  await browser.close();
}));
process.exitCode = failures ? 1 : 0;
