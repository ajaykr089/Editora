// Drives the built page in Chromium (Android's engine) and WebKit (iOS's), standing in for the native side.
// Usage: node scripts/check-page.mjs <path to playwright-core>, after `npm run build:page`.
import assert from 'node:assert/strict';
import { base, html, open, playwright } from './open-page.mjs';
import { colorStyles } from '../dist/colors.js';

const marker = (kind, text, author = 'Priya') =>
  `<span class="rte-track-${kind}" data-track-change="${kind}" data-track-author="${author}" data-track-time="2026-12-20T09:30:00.000Z">${text}</span>`;

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const PNG2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const figure = (width = 0, align = 'left') =>
  `<figure class="rte-media" data-align="${align}" style="display: table; margin: 1em auto 1em 0;"><img src="${PNG}" alt="cat"${width ? ` width="${width}" height="${width}" style="width: ${width}px; height: auto;"` : ''}></figure>`;
/** Without the looks that go with each element. */
const plain = (html) => html.replace(/ (style|src|class|height|data-media-type)="[^"]*"/g, '');

/** A picture with a corner each of red, green, blue and yellow, 400 by 200. */
const flag = (page) =>
  page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 400, height: 200 });
    const context = canvas.getContext('2d');
    ['red', 'lime', 'blue', 'yellow'].forEach((color, i) => {
      context.fillStyle = color;
      context.fillRect((i % 2) * 200, Math.floor(i / 2) * 100, 200, 100);
    });
    return canvas.toDataURL('image/png');
  });
async function inPage(browser, run) {
  const page = await browser.newPage();
  const result = await page.evaluate(run);
  await page.close();
  return result;
}
async function photo(browser) {
  const page = await browser.newPage();
  const url = await flag(page);
  await page.close();
  return figure().replace(PNG, url).replace('alt="cat"', 'alt="flag"');
}
/** Pictures of another site: open.test lets the page read them, closed.test does not. */
async function served(e) {
  const body = Buffer.from((await flag(e.page)).split(',')[1], 'base64');
  await e.page.route('http://open.test/**', (route) => route.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body }));
  await e.page.route('http://closed.test/**', (route) => route.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': 'http://someone-else.test' }, body }));
}
const MOVIE = 'http://movies.test/cat.mp4';
/** A video that never starts: the page has to do without what is in it. */
const movies = (e) => e.page.route('http://movies.test/**', (route) => route.fulfill({ contentType: 'video/mp4', body: '' }));
/** The attributes of each element in one order: the browsers do not agree on it. */
const sorted = (html) => html.replace(/<(\w+) ([^>]*)>/g, (_, tag, attributes) => `<${tag} ${(attributes.match(/[\w-]+="[^"]*"/g) ?? []).sort().join(' ')}>`);
async function cropping(e) {
  if (!(await e.state()).image) await e.page.tap('.editora-content img');
  await e.run('cropImage');
  await e.page.waitForSelector('.crop-picture canvas');
}
const frameOf = (e) => e.page.evaluate(() => {
  const { left, top, right, bottom, width, height } = document.querySelector('.rte-ie-crop').getBoundingClientRect();
  return { left, top, right, bottom, width, height };
});
async function drag(e, [x, y], [toX, toY]) {
  await e.page.mouse.move(x, y);
  await e.page.mouse.down();
  await e.page.mouse.move((x + toX) / 2, (y + toY) / 2);
  await e.page.mouse.move(toX, toY);
  await e.page.mouse.up();
  await e.page.waitForTimeout(60);
}
async function applied(e) {
  const before = (await e.messages('imageEdited')).length;
  await e.run('applyCrop');
  await e.page.waitForFunction((count) => window.__messages.filter((m) => m.type === 'imageEdited').length > count, before);
  await e.page.waitForTimeout(60);
  return (await e.messages('imageEdited')).at(-1);
}
/** The colours near the four corners: upper left, upper right, lower left, lower right. */
const corners = (e, url) =>
  e.page.evaluate(async (src) => {
    const image = new Image();
    await new Promise((resolve) => Object.assign(image, { onload: resolve, src }));
    const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    return [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]].map(([x, y]) => {
      const [r, g, b] = context.getImageData(Math.floor(canvas.width * x), Math.floor(canvas.height * y), 1, 1).data;
      return `${r > 128 ? 'r' : ''}${g > 128 ? 'g' : ''}${b > 128 ? 'b' : ''}`.replace('rg', 'yellow').replace(/^r$/, 'red').replace(/^g$/, 'green').replace(/^b$/, 'blue');
    }).join(' ');
  }, url);

const PRIYA = { id: 'u1', label: 'Priya Sharma' };
/** A mention, as the web editor writes it. */
const mention = (id = 'u1', name = '@Priya Sharma') =>
  `<span class="rte-mention" data-mention="true" data-mention-id="${id}" contenteditable="false" spellcheck="false">${name}</span>`;
const text = (html) => html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');

const TRACKED = { trackChanges: { author: 'Ana', enabled: true } };

const rows = (...lines) => `<table class="rte-table"><tbody>${lines.map((line) => `<tr>${[...line].map((text) => `<td><p>${text}</p></td>`).join('')}</tr>`).join('')}</tbody></table>`;
const TABLE = '<table class="rte-table"><thead><tr><th><p>a</p></th><th><p>b</p></th></tr></thead><tbody><tr><td><p>c</p></td><td><p>d</p></td></tr></tbody></table>';
/** How wide each column is, by the first row that has them all. */
const shown = (e) =>
  e.page.evaluate(() => {
    const lines = [...document.querySelectorAll('.editora-content tr')].sort((a, b) => b.cells.length - a.cells.length);
    return [...lines[0].cells].map((cell) => Math.round(cell.getBoundingClientRect().width));
  });
/** The browsers draw with parts of a pixel, and a width is a whole one. */
const near = (actual, expected) => assert.ok(actual.length === expected.length && actual.every((width, i) => Math.abs(width - expected[i]) <= 1), `${actual} for ${expected}`);
const widths = (html) => [...html.matchAll(/<t[dh][^>]*?width: ([\d.]+)px/g)].map(([, width]) => Number(width));
const handles = (e) => e.page.evaluate(() => [...document.querySelectorAll('.table-handle')].filter((handle) => !handle.hidden).length);
/** Drags a handle of the table sideways. */
async function pull(e, name, by) {
  const { x, y, width, height } = await e.page.locator(`.table-handle-${name}`).boundingBox();
  const from = [x + width / 2, y + (name === 'corner' ? 12 : 30)];
  await drag(e, from, [from[0] + by, from[1]]);
}
/** A table at a glance: [H:a H:b][.:c .], H for a header, / between lines, *2x1 for a merged cell. */
const grid = (html) =>
  [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map(([, row]) =>
    `[${[...row.matchAll(/<t([dh])([^>]*)>(.*?)<\/t[dh]>/g)].map(([, kind, attributes, inner]) => {
      const text = inner.replace(/<\/p><p[^>]*>/g, '/').replace(/<[^>]+>/g, '');
      const span = (name) => attributes.match(new RegExp(`${name}="(\\d+)"`))?.[1] ?? 1;
      const merged = span('colspan') > 1 || span('rowspan') > 1 ? `*${span('colspan')}x${span('rowspan')}` : '';
      return (kind === 'h' ? 'H' : '.') + (text ? `:${text}` : '') + merged;
    }).join(' ')}]`).join('');

const tasks = (...items) => `<ul data-type="checklist">${items.map(([text, done]) => `<li data-type="checklist-item" data-checked="${!!done}"><p>${text}</p></li>`).join('')}</ul>`;
/** A checklist at a glance: [xMilk][ Eggs]. */
const list = (html) =>
  html.replace(/<ul data-type="checklist">(.*?)<\/ul>/g, '$1').replace(/<li data-type="checklist-item" data-checked="(true|false)"><p>(.*?)<\/p><\/li>/g, (_, done, text) => `[${done === 'true' ? 'x' : ' '}${text}]`);

/** Comments at a glance: {c1:Hello} in the text, {!c1:Hello} when it is resolved. */
const commented = (html) => {
  let out = html;
  for (let before = ''; before !== out; ) {
    before = out;
    out = out.replace(/<span(?=[^>]*class="rte-comment-anchor( rte-comment-anchor-resolved)?")(?=[^>]*data-comment-id="([^"]*)")[^>]*>((?:(?!<\/?span).)*)<\/span>/, (_, resolved, id, inner) => `{${resolved ? '!' : ''}${id}:${inner}}`);
  }
  return out;
};
const anchor = (id, text) => `<span id="${id}-a" class="rte-comment-anchor" data-comment-id="${id}" title="Commented text">${text}</span>`;
let seq = 0;
/** Tells the page which comments the app has. */
const tell = async (e, ids, set = [], record = false) => {
  await e.send({ type: 'comments', seq: (seq += 1), known: ids.map((id) => ({ id, anchorId: `${id}-a` })), set, record });
  await e.page.waitForTimeout(60);
};
const comment = async (e, id) => {
  await e.send({ type: 'startComment' });
  await e.send({ type: 'addComment', id, anchorId: `${id}-a` });
  await e.page.waitForTimeout(60);
};
const marks = async (e) => (await e.messages('comments')).at(-1).marks.map(({ id, resolved }) => (resolved ? `!${id}` : id)).join(' ');
const selectAll = (e, from, to) =>
  e.page.evaluate(([f, t]) => {
    const find = ([text, at]) => {
      const texts = document.createTreeWalker(document.querySelector('.editora-content'), NodeFilter.SHOW_TEXT);
      for (let node = texts.nextNode(); node; node = texts.nextNode()) if (node.data.includes(text)) return [node, node.data.indexOf(text) + at];
    };
    document.querySelector('.editora-content').focus();
    document.getSelection().setBaseAndExtent(...find(f), ...find(t));
  }, [from, to]).then(() => e.page.waitForTimeout(60));

const checks = {
  "the colors of the app win over the editor's own, and contentCSS over them": async (b) => {
    const css = colorStyles({ text: '#101010', mutedText: '#505050', link: '#a00000', border: '#00a000', surface: '#eeeeaa', primary: '#7c3aed', onPrimary: '#ffff00', mentionText: '#0000a0', mentionBackground: '#ddddff' });
    const content = `<h2>Head</h2><p>Text <a href="https://a.test">link</a> <code>code</code> ${mention()}</p><blockquote><p>quote</p></blockquote><ul data-type="checklist"><li data-type="checklist-item" data-checked="true"><p>done</p></li></ul>${rows('ab')}`;
    const looks = (e) => e.page.evaluate(() => {
      const of = (selector, name, part) => getComputedStyle(document.querySelector(selector), part)[name].replace(/^rgb\((\d+), (\d+), (\d+)\)$/, (_, ...parts) => `#${parts.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`);
      const box = '.editora-content li';
      return {
        h2: of('h2', 'color'), p: of('.editora-content > p', 'color'), link: of('p a', 'color'), code: of('code', 'color'), codeBack: of('code', 'backgroundColor'), quote: of('blockquote p', 'color'),
        mention: of('.rte-mention', 'color'), mentionBack: of('.rte-mention', 'backgroundColor'), done: of(`${box} > p`, 'color'), box: of(box, 'backgroundColor', '::before'), tick: of(box, 'backgroundColor', '::after'), cell: of('td', 'borderLeftColor'),
      };
    });
    const wanted = { h2: '#101010', p: '#101010', link: '#a00000', code: '#101010', codeBack: '#eeeeaa', quote: '#505050', mention: '#0000a0', mentionBack: '#ddddff', done: '#505050', box: '#7c3aed', tick: '#ffff00', cell: '#00a000' };
    for (const theme of ['light', 'dark']) {
      const e = await open(b, { theme, html: content, css });
      assert.deepEqual(await looks(e), wanted, theme);
      await e.send({ type: 'configure', options: { css: `${css}.editora-content { color: #222222; } .editora-content a { color: #333333; }` } });
      const { p, link } = await looks(e);
      assert.deepEqual([p, link], ['#222222', '#333333'], `contentCSS, ${theme}`);
      await e.close();
    }
    const e = await open(b, { theme: 'dark', html: content });
    const { p, link } = await looks(e);
    assert.notEqual(link, p, 'in the dark, a link does not look like the text');
    return e;
  },
  async 'a screen reader hears whether an item of a checklist is done, in the words of the app'(b) {
    const e = await open(b, { html: '<ul data-type="checklist"><li data-type="checklist-item" data-checked="true"><p>a</p></li><li data-type="checklist-item"><p>b</p></li></ul>' });
    const said = () => e.page.evaluate(() => [...document.querySelectorAll('.editora-content li')].map((item) => /\/ "(.*)"$/.exec(getComputedStyle(item, '::before').content)?.[1]));
    assert.deepEqual(await said(), ['Done', 'Not done']);
    await e.send({ type: 'configure', options: { css: ":root { --editora-checked: 'Fertig'; --editora-unchecked: 'Offen'; }" } });
    assert.deepEqual(await said(), ['Fertig', 'Offen']);
    return e;
  },
  async 'puts other text in the document as one step for Undo'(b) {
    const start = `<p>The boler was drity.</p>${figure()}<p>We cleand it.</p>`;
    const better = `<h2>Boiler</h2><p>The boiler was dirty.</p>${figure()}<p>We cleaned it.</p>`;
    const e = await open(b, { html: start, trackChanges: { enabled: true, author: 'Ana' } });
    let id = 100;
    const replace = async (html, from) => {
      await e.send({ type: 'replaceHTML', id: ++id, html, from });
      return (await e.messages('replaced')).find((m) => m.id === id).done;
    };
    const from = await e.html();
    await e.page.evaluate(() => (window.picture = document.querySelector('.editora-content img')));
    assert.equal(await replace(better, '<p>What it was before</p>'), false);
    assert.equal(await e.html(), from);
    assert.equal(await replace(better, from), true);
    assert.equal(plain(await e.html()), plain(better));
    await e.page.waitForFunction(() => window.__messages.some((m) => m.type === 'change' && m.html.includes('The boiler was dirty')));
    await e.run('undo');
    assert.equal(plain(await e.html()), plain(from));
    await e.run('redo');
    assert.equal(plain(await e.html()), plain(better));
    // Only what is different is new, and nothing in it can run.
    await replace(`${better}<p onclick="x()">And <script>x()</script>more</p>`);
    assert.equal(plain(await e.html()), plain(`${better}<p>And more</p>`));
    await e.run('undo');
    assert.equal(plain(await e.html()), plain(better));
    await replace('');
    assert.equal(await e.html(), '');
    await e.run('undo');
    assert.equal(plain(await e.html()), plain(better));
    return e;
  },
  async 'comments on the selected text, as one step for Undo'(b) {
    const e = await open(b);
    await tell(e, []);
    await e.select(0, 5);
    await comment(e, 'c1');
    assert.equal((await e.messages('commentStarted'))[0].quote, 'Hello');
    assert.deepEqual((await e.messages('commentAdded'))[0], { type: 'commentAdded', id: 'c1', placed: true });
    assert.equal(await e.html(), `<p>${anchor('c1', 'Hello')} world</p>`);
    assert.equal(await marks(e), 'c1');
    await e.page.waitForTimeout(400);
    assert.match((await e.messages('change')).at(-1).html, /comment-anchor/);
    await e.run('undo');
    assert.equal(await e.html(), '<p>Hello world</p>');
    await e.page.waitForTimeout(60);
    assert.equal(await marks(e), '');
    await e.run('redo');
    await e.page.waitForTimeout(60);
    assert.equal(await marks(e), 'c1');
    return e;
  },
  async 'comments on several paragraphs without joining or cutting them'(b) {
    const e = await open(b, { html: '<p>One two</p><ul><li>three</li><li>four <b>five</b> six</li></ul><p>seven</p>' });
    await tell(e, []);
    await selectAll(e, ['One two', 4], ['five', 2]);
    await comment(e, 'c1');
    assert.equal((await e.messages('commentStarted'))[0].quote, 'two three four fi');
    const html = await e.html();
    assert.equal(commented(html).replace(/ class="[^"]*"/g, ''), '<p>One {c1:two}</p><ul><li>{c1:three}</li><li>{c1:four }<b>{c1:fi}ve</b> six</li></ul><p>seven</p>');
    assert.equal(html.split('id="c1-a"').length, 3 - 1);
    await tell(e, ['c1'], [{ id: 'c1', resolved: true }], true);
    assert.equal(await marks(e), '!c1');
    assert.equal((await e.html()).split('anchor-resolved').length - 1, 4);
    await tell(e, ['c1'], [{ id: 'c1', resolved: true, removed: true }], true);
    assert.doesNotMatch(await e.html(), /comment/);
    await e.run('undo');
    await e.page.waitForTimeout(60);
    assert.equal(await marks(e), '!c1');
    return e;
  },
  async 'takes a mention into a comment whole, and leaves a suggestion in one piece'(b) {
    const e = await open(b, { ...TRACKED, html: `<p>Ask ${mention()} about ${marker('insert', 'red paint')} now</p>` });
    await tell(e, []);
    await selectAll(e, ['Ask', 1], ['red paint', 3]);
    await comment(e, 'c1');
    const html = await e.html();
    assert.equal(html.split('data-track-change=').length, 2);
    assert.equal(commented(html.replace(/<span[^>]*mention[^>]*>(.*?)<\/span>/, '$1')).replace(/<span[^>]*track[^>]*>(.*?)<\/span>/, '[$1]'), '<p>A{c1:sk @Priya Sharma about }[{c1:red} paint] now</p>');
    assert.equal((await e.state()).changeCount, 1);
    return e;
  },
  async 'a comment is not a suggested change'(b) {
    const e = await open(b, TRACKED);
    await tell(e, []);
    await e.select(0, 5);
    await comment(e, 'c1');
    await tell(e, ['c1'], [{ id: 'c1', resolved: true }], true);
    assert.equal((await e.state()).changeCount, 0);
    assert.equal(commented(await e.html()), '<p>{!c1:Hello} world</p>');
    return e;
  },
  async 'text typed behind a comment, and the next line, are not part of it'(b) {
    for (const config of [{}, TRACKED]) {
      const e = await open(b, { ...config, html: '<p>Hello world</p>' });
      await tell(e, []);
      await e.select(6, 11);
      await comment(e, 'c1');
      await e.page.keyboard.type(' and more', { delay: 30 });
      await e.page.waitForTimeout(80);
      assert.equal(text(commented(await e.html())), 'Hello {c1:world} and more');
      await e.close();
      const f = await open(b, { ...config, html: `<p>Hello ${anchor('c1', 'world')}</p>` });
      await tell(f, ['c1']);
      await f.cell('world', 5);
      await f.page.keyboard.press('Enter');
      await f.page.waitForTimeout(60);
      await f.page.keyboard.type('next', { delay: 30 });
      await f.page.waitForTimeout(80);
      const html = commented(await f.html());
      assert.match(html, /\{c1:world\}/);
      assert.equal(text(html).replace(/\u200b/g, ''), 'Hello {c1:world}next');
      // In the middle it grows.
      await f.cell('world', 2);
      await f.page.keyboard.type('X');
      await f.page.waitForTimeout(80);
      assert.equal(text((await f.html()).replace(/.*comment-anchor[^>]*>/, '').replace(/<\/p>.*/, '')).replace(/\u200b/g, ''), 'woXrld');
      assert.deepEqual(f.errors, []);
      if (config === TRACKED) return f;
      await f.close();
    }
  },
  async 'types behind a comment on part of a suggestion, and not at the end of it'(b) {
    for (const inside of ['hi you there', 'hi you<b> there</b>', 'hi <i>you</i> there', 'hi <i>you</i><b> there</b>']) {
      const e = await open(b, {
        html: `<p>One <span class="rte-track-insert" data-track-change="insert" data-track-author="A">${inside}</span> two</p>`,
        trackChanges: { author: 'A', enabled: true },
      });
      await tell(e, []);
      await e.page.evaluate(() => {
        const texts = [];
        const walker = document.createTreeWalker(document.querySelector('.editora-content'), 4);
        while (walker.nextNode()) texts.push(walker.currentNode);
        const text = texts.find((node) => node.data.includes('you'));
        document.querySelector('.editora-content').focus();
        getSelection().setBaseAndExtent(text, text.data.indexOf('you'), text, text.data.indexOf('you') + 3);
      });
      await e.page.waitForTimeout(60);
      await e.page.evaluate(() => {
        window.__editora.receive({ type: 'startComment' });
        window.__editora.receive({ type: 'addComment', id: 'c1', anchorId: 'c1-anchor' });
      });
      await e.page.keyboard.type(' ab', { delay: 15 });
      await e.page.waitForTimeout(60);
      const [text, comment] = await e.page.evaluate(() => [document.querySelector('.editora-content p').textContent, document.querySelector('.rte-comment-anchor').textContent].map((part) => part.replace(/\u200b/g, '').replace(/\u00a0/g, ' ')));
      assert.equal(text, 'One hi you ab there two', inside);
      assert.equal(comment, 'you', inside);
      if (inside.endsWith('</i><b> there</b>')) return e;
      await e.page.close();
    }
  },
  async 'keeps the space typed behind a mention, with a comment on it and without'(b) {
    for (const config of [{}, TRACKED]) {
      for (const commented of [false, true]) {
        const e = await open(b, { ...config, html: `<p>Ask ${mention()}</p>` });
        await tell(e, []);
        await e.page.evaluate((from) => {
          const line = document.querySelector('.editora-content p');
          line.parentElement.focus();
          document.getSelection().setBaseAndExtent(line, from, line, line.childNodes.length);
        }, commented ? 0 : 2);
        await e.page.waitForTimeout(60);
        if (commented) await comment(e, 'c1');
        await e.page.keyboard.type(' ab', { delay: 15 });
        await e.page.waitForTimeout(60);
        const read = (selector) => e.page.evaluate((it) => document.querySelector(it).textContent.replace(/[\u200b\ufeff]/g, '').replace(/\u00a0/g, ' '), selector);
        assert.equal(await read('.editora-content p'), 'Ask @Priya Sharma ab');
        assert.equal(await read('.rte-mention'), '@Priya Sharma');
        if (commented) assert.equal(await read('.rte-comment-anchor'), 'Ask @Priya Sharma');
        if (commented && config === TRACKED) return e;
        await e.page.close();
      }
    }
  },
  async 'typing before the comment field is there does not replace the text'(b) {
    const e = await open(b, TRACKED);
    await tell(e, []);
    await e.select(0, 5);
    await e.send({ type: 'startComment' });
    await e.page.keyboard.type('Wh');
    assert.equal(await e.html(), '<p>Hello world</p>');
    // The field has the focus now.
    await e.page.evaluate(() => document.activeElement.blur());
    await e.send({ type: 'addComment', id: 'c1', anchorId: 'c1-a' });
    await e.page.waitForTimeout(60);
    assert.equal(commented(await e.html()), '<p>{c1:Hello} world</p>');
    await selectAll(e, ['world', 5], ['world', 5]);
    await e.page.keyboard.type('you');
    assert.match(await e.html(), /world.*you/);
    return e;
  },
  async 'a comment does not move to other text when its own is gone before it is posted'(b) {
    for (const config of [{}, TRACKED]) {
      const e = await open(b, { ...config, html: '<p>One</p><p>two paint three</p>' });
      await tell(e, []);
      await selectAll(e, ['two', 4], ['two', 9]);
      await e.send({ type: 'startComment' });
      await e.page.evaluate(() => document.activeElement.blur());
      await selectAll(e, ['two', 4], ['two', 9]);
      await e.page.keyboard.type('x');
      await e.page.waitForTimeout(60);
      await e.send({ type: 'addComment', id: 'c1', anchorId: 'c1-a' });
      await e.page.waitForTimeout(60);
      // Struck out, the text is still there to comment on.
      const texts = await e.page.evaluate(() => [...document.querySelectorAll('.rte-comment-anchor')].map((element) => element.textContent));
      assert.deepEqual(texts, config === TRACKED ? ['paint'] : []);
      assert.equal((await e.messages('commentAdded'))[0].placed, config === TRACKED);
      if (config === TRACKED) return e;
      await e.page.close();
    }
  },
  async 'Undo of a comment leaves the caret where it is'(b) {
    const e = await open(b, { html: `<p>First ${anchor('c1', 'one')} here</p><p>Second</p><p>Third</p>` });
    await tell(e, ['c1']);
    await e.cell('Second', 0);
    await tell(e, ['c1'], [{ id: 'c1', resolved: true }], true);
    const caret = () => e.page.evaluate(() => `${getSelection().anchorNode.data}:${getSelection().anchorOffset}`);
    for (const name of ['undo', 'redo']) {
      await e.run(name);
      assert.equal(await caret(), 'Second:0');
    }
    assert.equal(await marks(e), '!c1');
    return e;
  },
  async 'text typed after a comment was deleted with its text has none of its looks'(b) {
    const e = await open(b, { html: `<p>The ${anchor('c1', 'fox')} ran</p>` });
    await tell(e, ['c1']);
    await e.cell('fox', 3);
    for (let i = 0; i < 3; i += 1) await e.page.keyboard.press('Backspace');
    await e.page.keyboard.type('cat', { delay: 30 });
    await e.page.waitForTimeout(80);
    assert.equal((await e.html()).replace(/&nbsp;/g, ' '), '<p>The cat ran</p>');
    assert.equal(await marks(e), '');
    return e;
  },
  async 'Enter in a comment leaves it on both halves, with one id'(b) {
    const e = await open(b, { html: `<p>${anchor('c1', 'Hello world')}</p>` });
    await tell(e, ['c1']);
    await e.cell('Hello', 5);
    await e.page.keyboard.press('Enter');
    await e.page.waitForTimeout(80);
    const html = await e.html();
    assert.match(commented(html), /^<p>\{c1:Hello\}<\/p><p>\{c1:(&nbsp;| )?world\}<\/p>$/);
    assert.equal(html.split('id="c1-a"').length - 1, 1);
    return e;
  },
  async 'a comment moves with text that is cut and pasted, and is not doubled by a copy'(b) {
    const e = await open(b, { html: `<p>Say ${anchor('c1', 'Hello <b>big</b> world')} now</p><p>End</p>` });
    await tell(e, ['c1']);
    const copied = `<p>Say ${anchor('c1', 'Hello <b>big</b> world')}${anchor('cx', '!')}</p>`;
    await e.cell('End', 3);
    await e.paste(copied, 'Say Hello big world!');
    assert.equal(commented(await e.html()).split('{').length, 2);
    await e.send({ type: 'setHTML', html: '<p>End</p>', document: 1 });
    await tell(e, ['c1']);
    await e.cell('End', 3);
    await e.paste(copied, 'Say Hello big world!');
    const html = await e.html();
    assert.match(commented(html), /Say \{c1:Hello <(b|strong)>big<\/\1> world\}!/);
    assert.match(html, /id="c1-a"/);
    assert.doesNotMatch(html, /[\uE000-\uF8FF]/);
    return e;
  },
  async 'lights up only comments the app has, and says which the caret is in'(b) {
    const e = await open(b, { html: `<p>${anchor('c1', 'One')} ${anchor('c2', 'Two')} ${anchor('c3', `Th${anchor('c1x', 'ree')}`)}</p>` });
    const color = (id) => e.page.evaluate((i) => getComputedStyle(document.getElementById(`${i}-a`)).backgroundImage, id);
    assert.equal(await color('c1'), 'none');
    await tell(e, ['c1', 'c3', 'c1x'], [{ id: 'c3', resolved: true }]);
    assert.match(await color('c1'), /gradient/);
    assert.equal(await color('c2'), 'none');
    assert.equal(await marks(e), 'c1 !c3 c1x');
    for (const [at, id] of [['One', 'c1'], ['Two', null], ['Th', 'c3'], ['ree', 'c1x']]) {
      await e.cell(at, 1);
      assert.equal((await e.state()).comment, id);
    }
    assert.equal((await e.messages('change')).length, 0);
    // Right beside a comment, where a tap on its text can leave the caret, but not a letter further.
    await tell(e, []);
    await e.send({ type: 'setHTML', html: `<p>with ${anchor('c1', 'paint')} soon</p><p>next</p>`, document: 2 });
    await tell(e, ['c1']);
    for (const [at, offset, id] of [['with', 5, 'c1'], ['with', 4, null], ['soon', -1, 'c1'], ['soon', 0, null], ['next', 0, null]]) {
      await selectAll(e, [at, offset], [at, offset]);
      assert.equal((await e.state()).comment, id, `${at} ${offset}`);
    }
    return e;
  },
  async 'opens the comment at the caret, and brings its text into view'(b) {
    const e = await open(b, { html: `${'<p>line</p>'.repeat(40)}<p>${anchor('c1', 'Far down')}</p>${'<p>line</p>'.repeat(40)}` });
    await tell(e, ['c1']);
    await e.cell('line', 1);
    await e.send({ type: 'startComment' });
    assert.equal((await e.messages('commentPressed')).at(-1).id, null);
    await e.send({ type: 'showComment', id: 'c1' });
    const top = () => e.page.evaluate(() => document.getElementById('c1-a').getBoundingClientRect().top);
    assert.ok((await top()) > 0 && (await top()) < 560);
    await e.page.setViewportSize({ width: 390, height: 200 });
    await e.page.waitForTimeout(100);
    assert.ok((await top()) > 0 && (await top()) < 180, String(await top()));
    assert.doesNotMatch(await e.html(), /outline/);
    return e;
  },
  async 'comments on a picture, a video, a recording and a file'(b) {
    const start = `<p>One</p><figure class="rte-media" data-align="left" style="display: table; max-width: 100%; margin: 1em auto 1em 0px;"><a href="https://x.test/"><img src="${PNG}" alt="A cat" width="120" height="80" style="display: block; max-width: 100%;"></a><figcaption>Tom</figcaption></figure><figure class="rte-media"><video src="${MOVIE}" controls="" width="160" height="90"></video></figure><figure class="rte-media"><audio src="http://movies.test/a.m4a" controls=""></audio></figure><p><a class="rte-file" href="https://files.test/r.pdf">r.pdf</a></p><p>Two <img src="${PNG}" alt="" width="40" height="40"> three</p>`;
    const e = await open(b, TRACKED);
    await movies(e);
    await e.send({ type: 'setHTML', html: start, document: 1 });
    await tell(e, []);
    await e.page.waitForTimeout(80);
    const first = await e.html();
    const started = [];
    for (const [id, selector] of [['c1', 'figure img'], ['c2', 'figure:has(video)'], ['c3', 'figure:has(audio)'], ['c4', '.rte-file'], ['c5', 'p img']]) {
      await e.page.tap(`.editora-content ${selector}`);
      assert.equal((await e.state()).comment, null);
      const wide = await e.page.locator(`.editora-content ${selector}`).boundingBox();
      await comment(e, id);
      const { quote, object } = (await e.messages('commentStarted')).at(-1);
      started.push(`${object} ${quote}`);
      const state = await e.state();
      assert.equal(state.comment, id);
      assert.equal(state.changeCount, 0, `${id} ${await e.html()}`);
      const now = await e.page.locator(`.editora-content ${selector}`).boundingBox();
      assert.ok(Math.abs(now.width - wide.width) < 1 && Math.abs(now.height - wide.height) < 1, `${id} ${JSON.stringify([wide, now])}`);
    }
    assert.deepEqual(started, ['image A cat', 'video ', 'audio ', 'file r.pdf', 'image ']);
    const last = (await e.messages('comments')).at(-1).marks.map(({ id, object }) => `${id} ${object}`);
    assert.deepEqual(last, ['c1 image', 'c2 video', 'c3 audio', 'c4 file', 'c5 image']);
    const html = await e.html();
    assert.match(html, /<figure[^>]*><span [^>]*data-comment-id="c1"[^>]*><a [^>]*><img [^>]*><\/a><\/span><figcaption/);
    assert.match(html, /<p><span [^>]*data-comment-id="c4"[^>]*><a class="rte-file"/);
    // Pressed again, it opens the one there is.
    await e.page.tap('.editora-content figure img');
    await e.send({ type: 'startComment' });
    assert.equal((await e.messages('commentPressed')).at(-1).id, 'c1');
    const outline = (id) => e.page.evaluate((i) => getComputedStyle(document.querySelector(`[data-comment-id="${i}"]`)).outlineStyle, id);
    assert.equal(await outline('c1'), 'solid');
    await e.send({ type: 'showComment', id: 'c1' });
    await e.send({ type: 'showComment', id: null });
    // The document goes on working around it.
    await e.run('undo');
    assert.doesNotMatch(await e.html(), /c5/);
    await e.run('redo');
    assert.match(await e.html(), /c5/);
    await tell(e, ['c1', 'c2', 'c3', 'c4', 'c5'], [{ id: 'c1', resolved: true }], true);
    assert.equal(await outline('c1'), 'dashed');
    await tell(e, ['c1', 'c2', 'c3', 'c4', 'c5'], ['c1', 'c2', 'c3', 'c4', 'c5'].map((id) => ({ id, resolved: false, removed: true })), true);
    assert.equal(sorted(await e.html()), sorted(first));
    assert.equal((await e.state()).changeCount, 0);
    return e;
  },
  async 'a comment stays on a picture or a file that is changed'(b) {
    const start = `<p>One</p><figure class="rte-media" data-align="left"><video src="${MOVIE}" controls="" width="160" height="90"></video></figure><p><a class="rte-file" href="https://files.test/r.pdf">r.pdf</a></p><p>Two <img src="${PNG}" alt="" width="40" height="40"> three</p><p>End</p>`;
    const e = await open(b);
    await movies(e);
    await e.send({ type: 'setHTML', html: start, document: 1 });
    await tell(e, []);
    await e.page.tap('.editora-content figure:has(video)');
    await comment(e, 'c1');
    await e.run('updateMedia', { size: 'medium', align: 'center', caption: 'Tom' });
    await e.run('moveMediaDown');
    await e.run('updateMedia', { url: 'https://youtu.be/dQw4w9WgXcQ' });
    assert.match(await e.html(), /<p><a class="rte-file"[^]*<figure [^>]*data-provider="youtube"[^>]*><span [^>]*data-comment-id="c1"[^>]*><iframe [^>]*><\/iframe><\/span><figcaption[^>]*>Tom/);
    await e.page.tap('.editora-content .rte-file');
    await comment(e, 'c2');
    await e.run('updateMedia', { name: 'new.pdf' });
    await e.run('moveMediaDown');
    await e.run('moveMediaDown');
    assert.match(await e.html(), /three<\/p><p><span [^>]*data-comment-id="c2"[^>]*><a [^>]*>new\.pdf<\/a><\/span><\/p><p>End/);
    // One in a line of text gets a place of its own, with its comment.
    await e.page.tap('.editora-content p img');
    await comment(e, 'c3');
    await e.run('updateImage', { align: 'right' });
    assert.match(await e.html(), /<figure [^>]*data-align="right"[^>]*><span [^>]*data-comment-id="c3"[^>]*><img [^>]*><\/span><\/figure>/);
    assert.equal((await e.html()).match(/data-comment-id/g).length, 3);
    // Deleted with what it is on, and back with it.
    await e.run('removeImage');
    assert.doesNotMatch(await e.html(), /c3|<img/);
    await e.run('undo');
    assert.match(await e.html(), /c3[^]*<img/);
    // Not in a gallery.
    await e.send({ type: 'setHTML', html: `<figure class="rte-media rte-gallery"><img src="${PNG}" alt="" width="40" height="40"><img src="${PNG}" alt="" width="40" height="40"></figure><p>x</p>`, document: 2 });
    await e.page.tap('.editora-content figure img');
    assert.equal((await e.state()).image.canComment, false);
    e.errors.splice(0, e.errors.length, ...e.errors.filter((error) => !/fram|content security/i.test(error)));
    return e;
  },
  async 'comments on a document that can only be read'(b) {
    const e = await open(b, { editable: false, html: `<p>Hello world ${anchor('c1', 'here')}</p>` });
    await tell(e, ['c1']);
    await e.page.evaluate(() => {
      const node = document.querySelector('.editora-content p').firstChild;
      document.getSelection().setBaseAndExtent(node, 0, node, 5);
    });
    await e.page.waitForTimeout(60);
    await comment(e, 'c2');
    assert.equal(commented(await e.html()), '<p>{c2:Hello} world {c1:here}</p>');
    await e.page.waitForTimeout(500);
    assert.match((await e.messages('change')).at(-1)?.html ?? '', /c2/);
    await e.page.touchscreen.tap(...(await e.page.evaluate(() => { const r = document.getElementById('c1-a').getBoundingClientRect(); return [r.left + 10, r.top + 8]; })));
    await e.page.waitForTimeout(100);
    assert.equal((await e.messages('commentPressed')).at(-1).id, 'c1');
    return e;
  },
  async 'formats the selection and reports it'(b) {
    const e = await open(b);
    await e.select(0, 5);
    await e.run('bold');
    assert.equal(await e.html(), '<p><b>Hello</b> world</p>');
    assert.equal((await e.state()).bold, true);
    await e.run('undo');
    assert.equal(await e.html(), '<p>Hello world</p>');
    await e.run('redo');
    assert.match(await e.html(), /<b>Hello/);
    return e;
  },
  async 'turns formatting on for the next typed text'(b) {
    const e = await open(b);
    await e.select(11, 11);
    await e.run('italic');
    assert.equal((await e.state()).italic, true);
    await e.page.keyboard.type('!');
    assert.match(await e.html(), /world<i>!<\/i>/);
    return e;
  },
  async 'toggles headings, lists and quotes'(b) {
    const e = await open(b);
    await e.select(2, 2);
    await e.run('heading2');
    assert.equal(await e.html(), '<h2>Hello world</h2>');
    let state = await e.state();
    assert.equal(state.block, 'heading2');
    assert.equal(state.bold, false);
    await e.run('heading2');
    assert.equal(await e.html(), '<p>Hello world</p>');
    await e.run('bulletList');
    assert.equal((await e.state()).bulletList, true);
    assert.match(await e.html(), /<ul>.*Hello world.*<\/ul>/);
    await e.run('orderedList');
    state = await e.state();
    assert.deepEqual([state.bulletList, state.orderedList], [false, true]);
    await e.run('orderedList');
    await e.run('blockquote');
    assert.equal((await e.state()).blockquote, true);
    return e;
  },
  async 'links the selection after the focus went to a native field'(b) {
    const e = await open(b);
    await e.select(6, 11);
    await e.page.evaluate(() => {
      document.activeElement.blur();
      document.getSelection().removeAllRanges();
    });
    await e.send({ type: 'focus' });
    await e.run('setLink', { url: 'example.com' });
    assert.equal(await e.html(), '<p>Hello <a href="https://example.com">world</a></p>');
    assert.equal((await e.state()).link, 'https://example.com');
    await e.run('undo');
    assert.equal(await e.html(), '<p>Hello world</p>');
    await e.run('setLink', { url: 'javascript:alert(1)' });
    assert.equal(await e.html(), '<p>Hello world</p>');
    assert.equal((await e.messages('error')).length, 1);
    return e;
  },
  async 'inserts a link into an empty document'(b) {
    const e = await open(b, { html: '' });
    await e.send({ type: 'focus' });
    await e.run('setLink', { url: 'https://a.co', text: 'A' });
    assert.equal(await e.html(), '<p><a href="https://a.co">A</a></p>');
    return e;
  },
  async 'reports typing and an empty document'(b) {
    const e = await open(b, { html: '' });
    assert.equal((await e.state()).empty, true);
    await e.send({ type: 'focus' });
    await e.page.keyboard.type('Hi');
    assert.equal(await e.html(), '<p>Hi</p>');
    assert.equal((await e.state()).empty, false);
    await e.page.waitForFunction(() => window.__messages.some((m) => m.type === 'change'));
    assert.equal((await e.messages('change')).at(-1).html, '<p>Hi</p>');
    return e;
  },
  async 'keeps the caret in sight when the keyboard opens'(b) {
    const e = await open(b, { html: Array.from({ length: 12 }, (_, i) => `<p>Line ${i}</p>`).join('') });
    await e.select(3, 3, '.editora-content p:nth-child(11)');
    await e.page.setViewportSize({ width: 390, height: 260 });
    await e.page.waitForTimeout(150);
    const bottom = await e.page.evaluate(() => document.getSelection().getRangeAt(0).startContainer.parentElement.getBoundingClientRect().bottom);
    assert.ok(bottom <= 260 && bottom > 0, `caret line ends at ${bottom} of 260`);
    return e;
  },
  async 'keeps the caret in sight while typing'(b) {
    for (const config of [{}, TRACKING]) {
      for (const [html, last] of [['<p>Hello</p>', 'p'], ['<ul><li>Hello</li></ul>', 'li']]) {
        const e = await open(b, { ...config, html });
        await e.page.setViewportSize({ width: 390, height: 200 });
        await e.select(5, 5, `.editora-content ${last}`);
        const caret = () => e.page.evaluate(() => {
          const range = document.getSelection().getRangeAt(0).cloneRange();
          const probe = document.createElement('span');
          probe.textContent = '\u200b';
          range.insertNode(probe);
          const { top, bottom } = probe.getBoundingClientRect();
          probe.remove();
          return { top, bottom };
        });
        // Leaving the list with Enter on an empty item is part of it.
        for (let i = 0; i < 9; i += 1) await e.page.keyboard.press('Enter');
        await e.page.waitForTimeout(80);
        let { top, bottom } = await caret();
        assert.ok(top >= 0 && bottom <= 200, `after Enter in ${last}: ${top} to ${bottom} of 200`);
        await e.page.evaluate(() => window.scrollTo(0, 0));
        await e.page.waitForTimeout(80);
        assert.equal(await e.page.evaluate(() => window.scrollY), 0, 'reading further up is still possible');
        await e.page.keyboard.type('x');
        await e.page.waitForTimeout(80);
        ({ top, bottom } = await caret());
        assert.ok(top >= 0 && bottom <= 200, `after typing in ${last}: ${top} to ${bottom} of 200`);
        assert.deepEqual(e.errors, []);
        if (config === TRACKING && last === 'li') return e;
        await e.close();
      }
    }
  },
  async 'follows the height of the text, both ways'(b) {
    const e = await open(b, { autoHeight: true, html: '<p>a</p>' });
    await e.page.waitForTimeout(80);
    const one = (await e.messages('height')).at(-1).height;
    assert.ok(one < 80, `one line is ${one}`);
    await e.send({ type: 'setHTML', html: '<p>a</p>'.repeat(10) });
    await e.page.waitForTimeout(80);
    assert.ok((await e.messages('height')).at(-1).height > one * 3);
    await e.send({ type: 'setHTML', html: '<p>a</p>' });
    await e.page.waitForTimeout(80);
    assert.equal((await e.messages('height')).at(-1).height, one);
    return e;
  },
  async 'is read-only on request, and hands taps on links over'(b) {
    const e = await open(b, { html: '<p><a href="https://a.co/x">go</a></p>', editable: false });
    await e.page.tap('a', { force: true });
    assert.deepEqual((await e.messages('link')).map((m) => m.url), ['https://a.co/x']);
    assert.equal(e.page.url(), 'http://page.test/');
    await e.run('setLink', { url: 'https://evil.example' });
    await e.run('bold');
    assert.equal(await e.html(), '<p><a href="https://a.co/x">go</a></p>');
    await e.send({ type: 'configure', options: { editable: true } });
    await e.select(0, 2, 'a');
    await e.run('bold');
    assert.match(await e.html(), /<b>/);
    return e;
  },
  async 'runs no script from the document'(b) {
    const e = await open(b, { html: '<p>x<img src="data:," onerror="window.__pwned=1"></p><script>window.__pwned=2</script>' });
    await e.page.evaluate(() => {
      // Past the sanitizer: the page's own policy must stop it.
      const script = document.createElement('script');
      script.textContent = 'window.__pwned = 3';
      document.body.append(script);
      const img = document.createElement('img');
      img.setAttribute('onerror', 'window.__pwned = 4');
      img.src = 'data:,';
      document.body.append(img);
    });
    await e.page.waitForTimeout(150);
    assert.equal(await e.page.evaluate(() => window.__pwned), undefined);
    e.errors.length = 0; // The refusals are logged as errors.
    return e;
  },
  async 'tracks typing, deleting and formatting'(b) {
    const e = await open(b, { trackChanges: { author: 'Me', enabled: true } });
    assert.equal((await e.state()).trackChanges, true);
    await e.select(11, 11);
    await e.page.keyboard.type('!?');
    let state = await e.state();
    assert.equal(state.changeCount, 1);
    assert.deepEqual([state.change?.kind, state.change?.author, state.change?.text], ['insert', 'Me', '!?']);
    assert.equal(state.underline, false);
    await e.select(0, 5);
    await e.page.keyboard.press('Backspace');
    assert.match(await e.html(), /rte-track-delete[^>]*>Hello</);
    await e.run('rejectAllChanges');
    assert.equal(await e.html(), '<p>Hello world</p>');
    await e.select(0, 5);
    await e.run('bold');
    assert.match(await e.html(), /data-track-change="format"/);
    await e.run('setLink', { url: 'https://a.co' });
    assert.match(await e.html(), /href="https:\/\/a\.co"/);
    await e.run('rejectAllChanges');
    assert.equal(await e.html(), '<p>Hello world</p>');
    await e.run('toggleTrackChanges');
    assert.equal((await e.state()).trackChanges, false);
    return e;
  },
  async 'does not take the look of a suggestion for formatting, in a changed block either'(b) {
    const e = await open(b, { trackChanges: { author: 'Me', enabled: true } });
    await e.select(11, 11);
    await e.page.keyboard.type('!');
    await e.run('heading3');
    assert.match(await e.html(), /<h3[^>]*data-track-change="block"/);
    // Beside the suggestion, not in it: where a phone keyboard leaves the caret.
    const underline = await e.page.evaluate(() => {
      const block = document.querySelector('.editora-content h3');
      document.getSelection().collapse(block, block.childNodes.length);
      return document.queryCommandState('underline');
    });
    assert.equal(underline, true, 'the browser takes the suggestion for underlined text');
    assert.equal((await e.state()).underline, false);
    return e;
  },
  async 'reviews one change by tap and by stepping'(b) {
    const e = await open(b, {
      html: `<p>It starts ${marker('delete', 'slowly')}${marker('insert', 'quickly')} here</p>`,
      trackChanges: { author: 'Me' },
    });
    assert.equal((await e.state()).changeCount, 2);
    await e.page.tap('.rte-track-insert');
    let state = await e.state();
    assert.deepEqual([state.change?.kind, state.change?.author, state.change?.text], ['insert', 'Priya', 'quickly']);
    assert.equal(await e.page.isVisible('.rte-track-card'), false);
    await e.run('acceptChange');
    state = await e.state();
    assert.equal(state.changeCount, 1);
    await e.run('nextChange');
    state = await e.state();
    assert.equal(state.change?.kind, 'delete');
    await e.run('acceptChange');
    assert.equal(await e.html(), '<p>It starts quickly here</p>');
    assert.equal((await e.state()).change, null);
    return e;
  },
  async 'steps on from a tapped change'(b) {
    const e = await open(b, {
      html: `<p>a ${marker('insert', 'one')} b ${marker('insert', 'two')} c ${marker('insert', 'three')}</p>`,
      trackChanges: { author: 'Me' },
    });
    await e.page.tap('.rte-track-insert');
    await e.run('nextChange');
    assert.equal((await e.state()).change?.text, 'two');
    await e.run('nextChange');
    assert.equal((await e.state()).change?.text, 'three');
    await e.run('previousChange');
    assert.equal((await e.state()).change?.text, 'two');
    return e;
  },
  async 'adds a picture between the halves of the paragraph, and undoes it'(b) {
    const e = await open(b);
    await e.select(5, 5);
    await e.run('insertImage', { url: PNG, alt: 'A "cat"', width: 120.4, align: 'center', caption: 'Our cat' });
    assert.equal(plain(await e.html()), '<p>Hello</p><figure data-align="center"><img alt="A &quot;cat&quot;" width="120"><figcaption>Our cat</figcaption></figure><p> world</p>');
    await e.page.keyboard.type('!');
    assert.match(plain(await e.html()), /<\/figure><p>! ?world<\/p>/);
    await e.run('undo');
    await e.run('undo');
    assert.equal(await e.html(), '<p>Hello world</p>');
    return e;
  },
  async 'keeps a picture as it is when the document is loaded again'(b) {
    const e = await open(b, { html: '' });
    await e.send({ type: 'focus' });
    await e.run('insertImage', { url: PNG, alt: '', align: 'right', caption: 'Note' });
    const html = await e.html();
    assert.equal(plain(html), '<figure data-align="right"><img alt=""><figcaption>Note</figcaption></figure><p><br></p>');
    await e.send({ type: 'setHTML', html });
    assert.equal(await e.html(), html);
    return e;
  },
  async 'refuses a picture address that would not last or not be safe'(b) {
    const e = await open(b);
    await e.select(5, 5);
    for (const url of ['file:///var/a.png', 'javascript:alert(1)', 'data:text/html,x', 'data:image/svg+xml,x', 'a.png']) await e.run('insertImage', { url, alt: '' });
    assert.equal(await e.html(), '<p>Hello world</p>');
    assert.equal((await e.messages('error')).length, 5);
    return e;
  },
  async 'selects a picture by tap, changes it, and undoes each change'(b) {
    const e = await open(b, { html: `<p>Above</p>${figure()}<p>Below</p>` });
    await e.page.tap('.editora-content img');
    let { image, focused } = await e.state();
    assert.deepEqual({ ...image, focused }, { id: null, status: 'ready', progress: 1, url: null, alt: 'cat', caption: '', align: 'left', size: 'full', canMoveUp: true, canMoveDown: true, replaces: false, canCrop: true, canRestore: false, canComment: true, focused: false });
    const start = plain(await e.html());
    await e.run('updateImage', { size: 'medium' });
    ({ image } = await e.state());
    assert.equal(image.size, 'medium');
    const width = await e.page.evaluate(() => document.querySelector('.editora-content img').getBoundingClientRect().width / document.querySelector('.editora-content').clientWidth);
    assert.ok(Math.abs(width - 0.5) < 0.01, `half as wide: ${width}`);
    await e.run('updateImage', { align: 'center', alt: 'A black cat', caption: 'Tom' });
    assert.match(plain(await e.html()), /<figure data-align="center"><img alt="A black cat"[^>]*><figcaption>Tom<\/figcaption><\/figure>/);
    ({ image } = await e.state());
    assert.equal(image.caption, 'Tom');
    await e.run('updateImage', { caption: '' });
    assert.doesNotMatch(await e.html(), /figcaption/);
    for (let i = 0; i < 3; i += 1) await e.run('undo');
    assert.equal(plain(await e.html()), start);
    return e;
  },
  async 'moves a picture past other blocks'(b) {
    const e = await open(b, { html: `<p>One</p><ul><li>Two</li></ul>${figure()}` });
    await e.page.tap('.editora-content img');
    await e.run('moveImageUp');
    assert.match(plain(await e.html()), /^<p>One<\/p><figure.*<\/figure><ul>/);
    await e.run('moveImageUp');
    assert.match(plain(await e.html()), /^<figure/);
    let { image } = await e.state();
    assert.equal(image.canMoveUp, false);
    await e.run('moveImageDown');
    await e.run('moveImageDown');
    assert.match(plain(await e.html()), /<\/ul><figure.*<\/figure><p><br><\/p>$/);
    ({ image } = await e.state());
    assert.equal(image.canMoveDown, false);
    return e;
  },
  async 'resizes a picture by its handle, as one step'(b) {
    const e = await open(b, { html: `<p>One</p>${figure(200)}` });
    await e.page.tap('.editora-content img');
    const box = await e.page.locator('.image-handle').boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await e.page.mouse.move(x, y);
    await e.page.mouse.down();
    await e.page.mouse.move(x - 40, y - 10, { steps: 4 });
    await e.page.mouse.move(x - 80, y - 10, { steps: 4 });
    await e.page.mouse.up();
    assert.match(await e.html(), /width="120"/);
    assert.equal((await e.state()).image.size, null);
    await e.run('undo');
    assert.match(await e.html(), /width="200"/);
    return e;
  },
  async 'keeps the handle of a wide picture away from the side of the screen'(b) {
    const e = await open(b, { html: `<p>One</p>${figure(358)}` });
    await e.page.tap('.editora-content img');
    const box = await e.page.locator('.image-handle').boundingBox();
    // Android's Back gesture starts there.
    assert.ok(box.x + box.width <= 390 - 40, `ends at ${box.x + box.width}`);
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await e.page.mouse.move(x, y);
    await e.page.mouse.down();
    await e.page.mouse.move(x - 100, y, { steps: 5 });
    await e.page.mouse.up();
    assert.match(await e.html(), /width="258"/);
    return e;
  },
  async 'deletes a picture, and selects it first when deleting beside it'(b) {
    const e = await open(b, { html: `<p>One</p>${figure()}<p>Two</p>` });
    await e.select(0, 0, '.editora-content p:last-child');
    await e.page.keyboard.press('Backspace');
    assert.match(await e.html(), /<figure/);
    assert.equal((await e.state()).image?.alt, 'cat');
    await e.run('removeImage');
    assert.equal(await e.html(), '<p>One</p><p>Two</p>');
    assert.equal((await e.state()).image, null);
    await e.run('undo');
    assert.match(await e.html(), /<figure/);
    return e;
  },
  async 'shows a photo while it uploads, and swaps it for the stored one'(b) {
    const e = await open(b);
    await e.select(5, 5);
    await e.send({ type: 'addImages', images: [{ id: 'a', preview: PNG, width: 40, height: 20 }, { id: 'b', preview: null }] });
    await e.page.waitForTimeout(80);
    assert.equal(await e.page.locator('[data-rte-media-pending]').count(), 2);
    assert.equal((await e.state()).uploading, 2);
    // What is not stored yet is not in the text the app saves.
    assert.equal(await e.html(), '<p>Hello</p><p> world</p>');
    await e.page.tap('[data-rte-media-pending="a"]');
    await e.send({ type: 'imageProgress', id: 'a', progress: 0.4 });
    let state = await e.state();
    assert.deepEqual([state.image.id, state.image.status, state.image.progress], ['a', 'uploading', 0.4]);
    await e.send({ type: 'imageFailed', id: 'b' });
    state = await e.state();
    assert.equal(state.uploading, 1);
    await e.send({ type: 'imageDone', id: 'a', url: PNG, alt: 'one' });
    await e.page.waitForTimeout(150);
    state = await e.state();
    assert.deepEqual([state.image.status, state.image.alt, state.uploading], ['ready', 'one', 0]);
    await e.page.tap('[data-rte-media-pending="b"]');
    await e.run('removeImage');
    assert.equal((await e.messages('imageCancelled')).at(-1).id, 'b');
    assert.equal(plain(await e.html()), '<p>Hello</p><figure data-align="left"><img alt="one"></figure><p> world</p>');
    await e.run('undo');
    assert.equal(await e.html(), '<p>Hello world</p>');
    return e;
  },
  async 'leaves no trace of a photo whose upload is cancelled'(b) {
    const e = await open(b);
    await e.select(5, 5);
    await e.send({ type: 'addImages', images: [{ id: 'a', preview: PNG }] });
    await e.page.waitForTimeout(60);
    await e.page.tap('[data-rte-media-pending]');
    await e.run('removeImage');
    assert.equal(await e.html(), '<p>Hello world</p>');
    return e;
  },
  async 'keeps what is typed while a photo uploads'(b) {
    const e = await open(b);
    await e.select(11, 11);
    await e.send({ type: 'addImages', images: [{ id: 'a', preview: PNG }] });
    await e.page.waitForTimeout(60);
    await e.page.keyboard.type('More');
    await e.send({ type: 'imageDone', id: 'a', url: PNG, alt: '' });
    await e.page.waitForTimeout(150);
    assert.equal(plain(await e.html()), '<p>Hello world</p><figure data-align="left"><img alt=""></figure><p>More</p>');
    await e.run('undo');
    assert.equal(await e.html(), '<p>Hello world</p><p>More</p>');
    return e;
  },
  async 'makes a photo smaller when it is kept in the document'(b) {
    const e = await open(b);
    const big = await e.page.evaluate(() => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 3200, height: 1600 });
      canvas.getContext('2d').fillRect(0, 0, 3200, 1600);
      return canvas.toDataURL('image/jpeg');
    });
    await e.select(11, 11);
    await e.send({ type: 'addImages', images: [{ id: 'a', preview: big, width: 3200, height: 1600 }] });
    await e.send({ type: 'imageDone', id: 'a', url: null, alt: 'big' });
    await e.page.waitForFunction(() => document.querySelector('.editora-content img')?.naturalWidth);
    assert.deepEqual(await e.page.evaluate(() => { const i = document.querySelector('.editora-content img'); return [i.naturalWidth, i.naturalHeight]; }), [1600, 800]);
    return e;
  },
  async 'replaces a photo and keeps its size and side'(b) {
    const e = await open(b, { html: figure(120, 'right') });
    await e.page.tap('.editora-content img');
    await e.send({ type: 'holdImage', id: 'r' });
    assert.deepEqual([(await e.state()).image.replaces, (await e.state()).uploading], [true, 1]);
    // Something else is selected by the time it is stored.
    await e.run('deselectImage');
    await e.send({ type: 'replaceImage', id: 'r', url: PNG2, data: null, alt: 'dog' });
    await e.page.waitForTimeout(150);
    assert.equal((await e.state()).uploading, 0);
    const html = await e.html();
    assert.ok(html.includes(PNG2));
    assert.match(plain(html), /<figure data-align="right"><img alt="dog" width="120"/);
    return e;
  },
  async 'crops a picture by its corner, and stores it as another'(b) {
    const e = await open(b, { html: await photo(b) });
    const start = await e.html();
    await cropping(e);
    assert.deepEqual((await e.state()).crop, { status: 'ready', shape: 'free', width: 400, height: 200, changed: false });
    const { right, bottom, width, height } = await frameOf(e);
    await drag(e, [right - 2, bottom - 2], [right - 2 - width / 2, bottom - 2 - height / 2]);
    const { crop } = await e.state();
    assert.ok(Math.abs(crop.width - 200) < 4 && Math.abs(crop.height - 100) < 4 && crop.changed, JSON.stringify(crop));
    const { image, id } = await applied(e);
    assert.deepEqual([image.mimeType, image.fileName, image.uri.endsWith(image.base64)], ['image/png', 'image-edited.png', true]);
    // The upper left quarter was red.
    assert.equal(await corners(e, image.uri), 'red red red red');
    const { image: selected, uploading, crop: closed } = await e.state();
    assert.deepEqual([selected.id, selected.status, selected.replaces, selected.canCrop, uploading, closed], [id, 'uploading', true, false, 1, null]);
    // Nothing changes until it is stored.
    assert.equal(await e.html(), start);
    await e.send({ type: 'imageProgress', id, progress: 0.5 });
    assert.equal((await e.state()).image.progress, 0.5);
    await e.send({ type: 'replaceImage', id, url: PNG2, data: null, alt: null });
    await e.page.waitForTimeout(150);
    const html = await e.html();
    assert.ok(html.includes(PNG2) && html.includes('alt="flag"'));
    assert.equal((await e.state()).image.canRestore, false);
    await e.run('undo');
    assert.equal(await e.html(), start);
    return e;
  },
  async 'turns and mirrors a picture'(b) {
    for (const [commands, expected, size] of [
      [['rotateCropRight'], 'blue red yellow green', [200, 400]],
      [['rotateCropLeft'], 'green yellow red blue', [200, 400]],
      [['flipCrop'], 'green red yellow blue', [400, 200]],
      [['flipCropVertical'], 'blue yellow red green', [400, 200]],
      [['rotateCropRight', 'flipCrop'], 'red blue green yellow', [200, 400]],
      [['rotateCropRight', 'rotateCropRight'], 'yellow blue green red', [400, 200]],
    ]) {
      const e = await open(b, { html: await photo(b) });
      await cropping(e);
      for (const name of commands) await e.run(name);
      const { image } = await applied(e);
      assert.equal(await corners(e, image.uri), expected, commands.join());
      assert.deepEqual([image.width, image.height], size);
      await e.close();
    }
    return open(b);
  },
  async 'keeps the shape that is chosen, also when the picture is turned'(b) {
    const e = await open(b, { html: await photo(b) });
    await cropping(e);
    const shape = async () => {
      const { crop } = await e.state();
      return [crop.shape, Math.round((crop.width / crop.height) * 100) / 100];
    };
    await e.run('setCropShape', { shape: '1:1' });
    assert.deepEqual(await shape(), ['1:1', 1]);
    await e.run('setCropShape', { shape: '4:3' });
    assert.deepEqual(await shape(), ['4:3', 1.34]);
    const { left, top } = await frameOf(e);
    await drag(e, [left + 2, top + 2], [left + 62, top + 20]);
    assert.ok(Math.abs((await shape())[1] - 4 / 3) < 0.03);
    await e.run('rotateCropLeft');
    const [name, ratio] = await shape();
    assert.equal(name, '3:4');
    assert.ok(Math.abs(ratio - 3 / 4) < 0.03);
    await e.run('setCropShape', { shape: 'original' });
    assert.deepEqual(await shape(), ['original', 0.5]);
    return e;
  },
  async 'does not let the frame get too small to hold, nor scrolls the text behind it'(b) {
    const e = await open(b, { html: `${await photo(b)}${'<p>Line</p>'.repeat(60)}` });
    await cropping(e);
    const { right, bottom, left, top } = await frameOf(e);
    await drag(e, [right - 2, bottom - 2], [left + 3, top + 3]);
    const frame = await frameOf(e);
    assert.ok(frame.width >= 54 && frame.height >= 54, JSON.stringify(frame));
    assert.equal(await e.page.evaluate(() => scrollY), 0);
    // A tap beside it is not one on the text.
    await e.page.touchscreen.tap(20, 20);
    assert.ok((await e.state()).crop);
    assert.equal((await e.state()).focused, false);
    const hidden = () => e.page.evaluate(() => !!document.querySelector('.editora-content').closest('[aria-hidden="true"]'));
    assert.equal(await hidden(), true, 'a screen reader does not read the text behind it');
    await e.run('cancelCrop');
    assert.equal(await hidden(), false);
    return e;
  },
  async 'leaves a picture alone when cropping is cancelled, or changes nothing'(b) {
    const e = await open(b, { html: await photo(b) });
    const start = await e.html();
    await cropping(e);
    await e.run('rotateCropLeft');
    await e.run('cancelCrop');
    assert.equal((await e.state()).crop, null);
    assert.ok((await e.state()).image, 'still selected');
    await e.run('cropImage');
    await e.page.waitForTimeout(100);
    for (let i = 0; i < 4; i += 1) await e.run('rotateCropLeft');
    await e.run('applyCrop');
    assert.equal((await e.state()).crop, null);
    assert.equal((await e.messages('imageEdited')).length, 0);
    assert.equal(await e.html(), start);
    // Another document, or one that may not be changed, ends it.
    await cropping(e);
    await e.send({ type: 'setHTML', html: '<p>New</p>', document: 1 });
    assert.equal((await e.state()).crop, null);
    assert.equal(await e.page.locator('.crop-stage').count(), 0);
    return e;
  },
  async 'remembers the picture from before it was cropped, as the web editor does'(b) {
    const e = await open(b, { html: '<p>One</p>' });
    await served(e);
    await e.select(3, 3);
    await e.run('insertImage', { url: 'http://open.test/a.png', alt: 'flag', width: 120 });
    const start = await e.html();
    const crop = async (url) => {
      await cropping(e);
      await e.run('rotateCropLeft');
      const { id } = await applied(e);
      await e.send({ type: 'replaceImage', id, url, data: null, alt: null });
      await e.page.waitForTimeout(150);
      await e.run('deselectImage');
    };
    await crop('http://open.test/b.png');
    await crop('http://open.test/c.png');
    const html = await e.html();
    assert.match(html, /src="http:\/\/open\.test\/c\.png"/);
    // The first one, not the one in between.
    assert.match(html, /data-original-src="http:\/\/open\.test\/a\.png"/);
    assert.match(html, /width="120"/);
    await e.send({ type: 'setHTML', html, document: 1 });
    await e.page.tap('.editora-content img');
    assert.equal((await e.state()).image.canRestore, true);
    await e.run('restoreImage');
    assert.equal((await e.state()).image.canRestore, false);
    assert.equal(await e.html(), start);
    // Another photo has nothing to go back to.
    await e.run('undo');
    await e.page.tap('.editora-content img');
    await e.send({ type: 'holdImage', id: 'r' });
    await e.send({ type: 'replaceImage', id: 'r', url: PNG2, data: null, alt: 'dog' });
    await e.page.waitForTimeout(150);
    assert.doesNotMatch(await e.html(), /data-original-src/);
    return e;
  },
  async 'asks the app for a picture it may show but not read'(b) {
    const e = await open(b, { html: '<p>One</p><figure class="rte-media"><img src="http://closed.test/a.png" alt="x"></figure>' });
    await served(e);
    await e.page.tap('.editora-content img');
    await e.run('cropImage');
    await e.page.waitForFunction(() => window.__messages.some((m) => m.type === 'pictureNeeded'));
    assert.equal((await e.state()).crop.status, 'loading');
    await e.send({ type: 'picture', url: 'http://closed.test/a.png', data: await flag(e.page) });
    await e.page.waitForTimeout(100);
    assert.equal((await e.state()).crop.status, 'ready');
    await e.run('cancelCrop');
    await e.run('cropImage');
    await e.page.waitForTimeout(200);
    await e.send({ type: 'picture', url: 'http://closed.test/a.png', data: null });
    assert.equal((await e.state()).crop.status, 'failed');
    await e.run('cancelCrop');
    e.errors.length = 0;
    return e;
  },
  async 'changes the picture that was cropped, whatever happens meanwhile'(b) {
    const e = await open(b, { html: `${await photo(b)}<p>Text</p>${figure()}` });
    await cropping(e);
    await e.run('rotateCropLeft');
    const { id } = await applied(e);
    await e.run('deselectImage');
    await e.cell('Text', 4);
    await e.page.keyboard.type(' more');
    await e.run('undo');
    assert.equal((await e.state()).uploading, 1);
    await e.page.tap('.editora-content figure:last-of-type img');
    assert.equal((await e.state()).image.replaces, false);
    await e.send({ type: 'replaceImage', id, url: PNG2, data: null, alt: null });
    await e.page.waitForTimeout(150);
    assert.deepEqual(await e.page.evaluate((url) => [...document.querySelectorAll('.editora-content img')].map((i) => i.getAttribute('src') === url), PNG2), [true, false]);
    // Deleted while it is on its way: the app hears that it need not go on.
    await cropping(e);
    await e.run('rotateCropLeft');
    const next = await applied(e);
    await e.run('removeImage');
    assert.equal((await e.messages('imageCancelled')).at(-1).id, next.id);
    assert.equal((await e.state()).uploading, 0);
    // So does one the user calls off.
    await cropping(e);
    await e.run('rotateCropLeft');
    const last = await applied(e);
    await e.send({ type: 'imageFailed', id: last.id });
    assert.deepEqual([(await e.state()).image.status, (await e.state()).uploading], ['failed', 0]);
    await e.run('cancelImageChange');
    assert.equal((await e.messages('imageCancelled')).at(-1).id, last.id);
    assert.equal((await e.state()).image.status, 'ready');
    return e;
  },
  async 'tracks a cropped picture, and gives the old one back'(b) {
    const e = await open(b, { ...TRACKED, html: `<p>Above</p>${await photo(b)}<p>Below</p>` });
    const start = await e.html();
    const crop = async () => {
      await cropping(e);
      await e.run('rotateCropLeft');
      const { id } = await applied(e);
      await e.send({ type: 'replaceImage', id, url: PNG2, data: null, alt: null });
      await e.page.waitForTimeout(150);
    };
    await crop();
    assert.ok((await e.state()).changeCount > 0);
    await e.run('rejectAllChanges');
    assert.equal(await e.html(), start);
    await crop();
    await e.run('acceptAllChanges');
    const html = await e.html();
    assert.ok(html.includes(PNG2));
    assert.equal(html.match(/<img/g).length, 1);
    return e;
  },
  async 'crops where the picture is when the editor is taller than the screen'(b) {
    const e = await open(b, { autoHeight: true, html: `${'<p>Line</p>'.repeat(40)}${await photo(b)}${'<p>Line</p>'.repeat(40)}` });
    await e.page.setViewportSize({ width: 390, height: 4000 });
    await e.page.evaluate(() => Object.defineProperty(window.screen, 'height', { value: 800, configurable: true }));
    const middle = await e.page.evaluate(() => {
      const { top, bottom } = document.querySelector('.editora-content img').getBoundingClientRect();
      return (top + bottom) / 2;
    });
    await cropping(e);
    const stage = await e.page.locator('.crop-stage').boundingBox();
    assert.equal(Math.round(stage.height), 480);
    assert.ok(Math.abs(stage.y + stage.height / 2 - middle) < 2, `${stage.y} for ${middle}`);
    return e;
  },
  async 'does not take the focus when a picture changes'(b) {
    for (const config of [{}, TRACKED]) {
      const e = await open(b, { ...config, html: `<p>Above</p>${figure()}<p>Below</p>` });
      await e.cell('Above');
      await e.page.tap('.editora-content img');
      const focused = () => e.page.evaluate(() => document.activeElement.classList.contains('editora-content'));
      await e.run('updateImage', { size: 'small' });
      assert.equal(await focused(), false, 'after a new size');
      await e.send({ type: 'holdImage', id: 'r' });
      await e.send({ type: 'replaceImage', id: 'r', url: PNG2, data: null, alt: null });
      await e.page.waitForTimeout(200);
      assert.ok((await e.html()).includes(PNG2));
      assert.equal(await focused(), false, 'after another picture');
      // Someone who writes goes on writing.
      await e.run('deselectImage');
      await e.cell('Below', 5);
      await e.page.keyboard.type(' a');
      await e.page.tap('.editora-content img');
      await e.send({ type: 'holdImage', id: 's' });
      await e.run('deselectImage');
      await e.page.evaluate(() => {
        const content = document.querySelector('.editora-content');
        content.focus();
        getSelection().selectAllChildren(content.lastElementChild);
        getSelection().collapseToEnd();
      });
      await e.page.waitForTimeout(60);
      await e.send({ type: 'replaceImage', id: 's', url: PNG, data: null, alt: null });
      await e.page.waitForTimeout(200);
      await e.page.keyboard.type('b');
      assert.match(text(await e.html()), /Below ab$/);
      await e.close();
    }
    return open(b);
  },
  async 'crops a very large photo within what a phone can hold'(b) {
    const big = await inPage(b, () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 6000, height: 3000 });
      canvas.getContext('2d').fillStyle = 'red';
      canvas.getContext('2d').fillRect(0, 0, 6000, 3000);
      return canvas.toDataURL('image/jpeg', 0.5);
    });
    const e = await open(b, { html: figure().replace(PNG, big) });
    await cropping(e);
    await e.run('rotateCropLeft');
    const { image } = await applied(e);
    assert.deepEqual([image.width, image.height, image.mimeType], [2048, 4096, 'image/jpeg']);
    assert.equal(await corners(e, image.uri), 'red red red red');
    return e;
  },
  async 'gives a picture in a line of text a place of its own when it is aligned'(b) {
    const e = await open(b, { html: `<p>One<img src="${PNG}" alt="cat" width="60">two</p>` });
    await e.page.tap('.editora-content img');
    await e.run('updateImage', { align: 'center' });
    assert.match(plain(await e.html()), /^<p>One<\/p><figure data-align="center"><img[^>]*><\/figure><p>two<\/p>$/);
    return e;
  },
  async 'hands a pasted picture to the app'(b) {
    const e = await open(b);
    await e.select(5, 5);
    await e.page.evaluate(async (url) => {
      const bytes = Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0));
      const data = new DataTransfer();
      data.items.add(new File([bytes], 'shot.png', { type: 'image/png' }));
      document.querySelector('.editora-content p').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, PNG);
    await e.page.waitForFunction(() => window.__messages.some((m) => m.type === 'imagePasted'));
    const [{ image }] = await e.messages('imagePasted');
    assert.deepEqual([image.mimeType, image.fileName, image.width, image.uri], ['image/png', 'shot.png', 1, PNG]);
    return e;
  },
  async 'tracks each of several photos, and undoes them while others upload'(b) {
    const e = await open(b, TRACKED);
    await e.select(5, 5);
    await e.send({ type: 'addImages', images: ['a', 'b', 'c'].map((id) => ({ id, preview: PNG })) });
    await e.send({ type: 'imageDone', id: 'a', url: PNG, alt: 'a' });
    await e.page.waitForTimeout(120);
    await e.send({ type: 'imageDone', id: 'b', url: PNG2, alt: 'b' });
    await e.page.waitForTimeout(120);
    const marked = () => e.page.evaluate(() => [...document.querySelectorAll('.editora-content figure img')].map((i) => [i.alt, !!i.closest('[data-track-change]')]));
    assert.deepEqual(await marked(), [['a', true], ['b', true]]);
    await e.run('undo');
    assert.deepEqual(await marked(), [['a', true]]);
    // The third goes on where it was.
    assert.equal((await e.state()).uploading, 1);
    await e.send({ type: 'imageDone', id: 'c', url: PNG, alt: 'c' });
    await e.page.waitForTimeout(120);
    assert.deepEqual(await marked(), [['a', true], ['c', true]]);
    await e.page.tap('.editora-content img');
    const { change } = await e.state();
    assert.equal(change?.object, 'picture');
    await e.run('rejectAllChanges');
    assert.equal(await e.html(), '<p>Hello world</p>');
    return e;
  },
  async 'tracks a picture that is added, and one that is deleted'(b) {
    const e = await open(b, { trackChanges: { author: 'Ana', enabled: true }, html: `<p>Hello world</p>${figure()}<p>End</p>` });
    const start = plain(await e.html());
    await e.select(5, 5);
    await e.run('insertImage', { url: PNG, alt: 'new' });
    assert.ok((await e.state()).changeCount > 0);
    await e.run('rejectAllChanges');
    assert.equal(plain(await e.html()), start);
    await e.page.tap('.editora-content img');
    await e.run('removeImage');
    assert.match(await e.html(), /alt="cat"/);
    await e.run('rejectAllChanges');
    assert.equal(plain(await e.html()), start);
    await e.page.tap('.editora-content img');
    await e.run('removeImage');
    await e.run('acceptAllChanges');
    assert.equal(await e.html(), '<p>Hello world</p><p>End</p>');
    return e;
  },
  async 'shows a video while it uploads, and keeps its shape'(b) {
    const e = await open(b);
    await movies(e);
    await e.select(5, 5);
    await e.send({ type: 'addImages', images: [{ id: 'v', kind: 'video', preview: null, name: 'cat.mp4', size: 4200000, width: 1080, height: 1920 }] });
    await e.page.waitForTimeout(60);
    assert.equal(await e.html(), '<p>Hello</p><p> world</p>');
    await e.page.tap('[data-rte-media-pending]');
    await e.send({ type: 'imageProgress', id: 'v', progress: 0.4 });
    let state = await e.state();
    assert.equal(state.image, null);
    assert.deepEqual([state.media.kind, state.media.id, state.media.status, state.media.progress, state.media.name, state.media.bytes], ['video', 'v', 'uploading', 0.4, 'cat.mp4', 4200000]);
    await e.send({ type: 'imageDone', id: 'v', url: MOVIE, alt: '' });
    state = await e.until(({ uploading }) => !uploading);
    assert.deepEqual([state.media.id, state.media.status, state.media.url, state.media.size, state.uploading], [null, 'ready', MOVIE, 'full', 0]);
    const html = await e.html();
    // What the web editor makes of a video.
    assert.match(html, /^<p>Hello<\/p><figure class="rte-media" data-align="left"[^>]*><video [^>]*><\/video><\/figure><p> world<\/p>$/);
    assert.match(html, /controls/);
    assert.doesNotMatch(html, /preload|playsinline|contenteditable/);
    const { width, height } = await e.page.locator('.editora-content video').boundingBox();
    assert.ok(width <= 358 && Math.abs(height / width - 16 / 9) < 0.05, `${width} by ${height}`);
    await e.send({ type: 'setHTML', html, document: 1 });
    assert.equal(await e.html(), html);
    return e;
  },
  async 'changes a video, and undoes each change'(b) {
    const e = await open(b);
    await movies(e);
    await e.run('insertVideo', { url: MOVIE, width: 1600, height: 900 });
    await e.page.tap('.editora-content figure:has(video)');
    assert.equal((await e.state()).focused, false);
    await e.run('updateMedia', { size: 'medium' });
    let box = await e.page.locator('.editora-content video').boundingBox();
    assert.ok(Math.abs(box.width - 195) < 2 && Math.abs(box.height / box.width - 9 / 16) < 0.02, JSON.stringify(box));
    assert.equal((await e.state()).media.size, 'medium');
    await e.run('updateMedia', { size: 'full' });
    box = await e.page.locator('.editora-content video').boundingBox();
    assert.ok(box.width > 350 && Math.abs(box.height / box.width - 9 / 16) < 0.02, JSON.stringify(box));
    assert.equal((await e.state()).media.size, 'full');
    await e.run('updateMedia', { align: 'center' });
    await e.run('updateMedia', { caption: 'Our cat' });
    await e.run('updateMedia', { description: 'A cat asleep' });
    const { media } = await e.state();
    assert.deepEqual([media.align, media.caption, media.description], ['center', 'Our cat', 'A cat asleep']);
    assert.match(await e.html(), /aria-label="A cat asleep"[^]*<figcaption[^>]*>Our cat</);
    for (let i = 0; i < 6; i += 1) await e.run('undo');
    assert.equal(await e.html(), '<p>Hello world</p>');
    return e;
  },
  async 'adds a recording, plays it under the text, and swaps it'(b) {
    const SOUND = 'http://movies.test/note.m4a';
    const e = await open(b, { trackChanges: { author: 'You', enabled: false } });
    await movies(e);
    await e.select(5, 5);
    await e.send({ type: 'addImages', images: [{ id: 's', kind: 'audio', preview: null, name: 'note.m4a', size: 48000 }] });
    await e.page.waitForTimeout(60);
    assert.equal(await e.html(), '<p>Hello</p><p> world</p>');
    assert.ok((await e.page.locator('[data-rte-media-pending]').boundingBox()).height < 80);
    await e.send({ type: 'imageDone', id: 's', url: SOUND, alt: '' });
    await e.page.waitForTimeout(80);
    const html = await e.html();
    assert.match(html, /^<p>Hello<\/p><figure class="rte-media" data-align="left"[^>]*><audio [^>]*><\/audio><\/figure><p> world<\/p>$/);
    await e.send({ type: 'setHTML', html, document: 1 });
    assert.equal(await e.html(), html);
    await e.page.tap('.editora-content figure:has(audio)');
    let state = await e.state();
    assert.deepEqual([state.media.kind, state.media.url, state.media.size, state.focused], ['audio', SOUND, null, false]);
    const { height } = await e.page.locator('.editora-content figure').boundingBox();
    assert.ok(height >= 44, `${height}`);
    await e.run('playMedia');
    assert.equal((await e.state()).playing, true);
    const player = await e.page.locator('.player-stage').boundingBox();
    assert.ok(player.height < 120 && Math.round(player.y + player.height) === 600, JSON.stringify(player));
    assert.equal(await e.page.locator('editora-editor').getAttribute('aria-hidden'), null);
    await e.run('stopMedia');
    await e.run('updateMedia', { caption: 'From the meeting', description: 'Priya on the launch' });
    await e.send({ type: 'holdImage', id: 'x', kind: 'audio' });
    await e.send({ type: 'replaceMedia', id: 'x', url: 'http://movies.test/b.m4a', item: { id: 'x', kind: 'audio', preview: null } });
    state = await e.state();
    assert.deepEqual([state.media.url, state.media.caption, state.media.description], ['http://movies.test/b.m4a', 'From the meeting', '']);
    await e.run('undo');
    assert.match(await e.html(), /note\.m4a/);
    await e.send({ type: 'setHTML', html: '<p>One</p>', document: 2 });
    await e.run('toggleTrackChanges');
    await e.run('insertAudio', { url: SOUND });
    await e.page.tap('.editora-content figure:has(audio)');
    state = await e.state();
    assert.deepEqual([state.changeCount, state.change?.kind, state.change?.object], [1, 'insert', 'audio']);
    await e.run('insertAudio', { url: 'javascript:alert(1)' });
    assert.equal((await e.messages('error')).length, 1);
    return e;
  },
  async 'swaps a video for another, with its size, side and caption'(b) {
    const e = await open(b);
    await movies(e);
    await e.run('insertVideo', { url: MOVIE, width: 1600, height: 900 });
    await e.page.tap('.editora-content figure:has(video)');
    await e.run('updateMedia', { size: 'medium', align: 'right' });
    await e.run('updateMedia', { caption: 'Our cat', description: 'A cat' });
    const before = await e.html();
    await e.send({ type: 'holdImage', id: 'x', kind: 'video' });
    await e.send({ type: 'imageProgress', id: 'x', progress: 0.5 });
    let { media, uploading } = await e.state();
    assert.deepEqual([media.id, media.status, media.progress, media.replaces, media.url, uploading], ['x', 'uploading', 0.5, true, MOVIE, 1]);
    assert.equal(await e.html(), before);
    // The user goes on writing meanwhile.
    await e.run('deselectMedia');
    await e.cell('Hello', 5);
    await e.page.keyboard.type('!');
    await e.send({ type: 'replaceMedia', id: 'x', url: 'http://movies.test/dog.mp4', item: { id: 'x', kind: 'video', preview: null, width: 900, height: 1600 } });
    await e.page.tap('.editora-content figure:has(video)');
    ({ media, uploading } = await e.state());
    assert.deepEqual([media.id, media.replaces, media.url, media.size, media.align, media.caption, media.description, uploading], [null, false, 'http://movies.test/dog.mp4', 'medium', 'right', 'Our cat', '', 0]);
    const box = await e.page.locator('.editora-content video').boundingBox();
    assert.ok(Math.abs(box.height / box.width - 16 / 9) < 0.03, JSON.stringify(box));
    assert.match(await e.html(), /Hello!/);
    // To YouTube's player and back.
    await e.run('updateMedia', { url: 'https://youtu.be/dQw4w9WgXcQ' });
    ({ media } = await e.state());
    assert.deepEqual([media.kind, media.align, media.caption, media.size], ['player', 'right', 'Our cat', 'medium']);
    assert.match(await e.html(), /<figure class="rte-media rte-embed"[^>]*data-provider="youtube"/);
    await e.run('updateMedia', { url: MOVIE });
    assert.doesNotMatch(await e.html(), /embed|provider/);
    await e.run('updateMedia', { url: 'javascript:alert(1)' });
    assert.equal((await e.messages('error')).length, 1);
    assert.equal((await e.state()).media.url, MOVIE);
    await e.run('undo');
    await e.run('undo');
    assert.match(await e.html(), /dog\.mp4/);
    await e.run('undo');
    assert.match(await e.html(), /cat\.mp4[^]*A cat|A cat[^]*cat\.mp4/);
    e.errors.splice(0, e.errors.length, ...e.errors.filter((error) => !/fram|content security/i.test(error)));
    return e;
  },
  async 'swaps a file for another, or leaves it as it is'(b) {
    const file = '<p>One</p><p><a class="rte-file" href="https://files.test/r.pdf" data-file-size="9" data-file-type="application/pdf">r.pdf</a></p><p>Two</p>';
    const e = await open(b, { html: file });
    await e.page.tap('.rte-file');
    // Not what is selected.
    await e.send({ type: 'holdImage', id: 'v', kind: 'video' });
    assert.equal((await e.messages('imageCancelled')).at(-1).id, 'v');
    await e.send({ type: 'holdImage', id: 'x', kind: 'file' });
    await e.run('cancelMediaChange');
    assert.equal((await e.messages('imageCancelled')).at(-1).id, 'x');
    await e.send({ type: 'replaceMedia', id: 'x', url: 'https://files.test/n', item: { id: 'x', kind: 'file', preview: null, name: 'n.txt' } });
    assert.equal(sorted(await e.html()), sorted(file));
    await e.send({ type: 'holdImage', id: 'y', kind: 'file' });
    await e.send({ type: 'imageFailed', id: 'y' });
    assert.equal((await e.state()).media.status, 'failed');
    await e.send({ type: 'replaceMedia', id: 'y', url: 'https://files.test/n', item: { id: 'y', kind: 'file', preview: null, name: 'n.txt', size: 12, type: 'text/plain' } });
    const { media } = await e.state();
    assert.deepEqual([media.id, media.url, media.name, media.bytes], [null, 'https://files.test/n', 'n.txt', 12]);
    assert.equal(sorted(await e.html()), sorted('<p>One</p><p><a class="rte-file" href="https://files.test/n" data-file-size="12" data-file-type="text/plain" title="n.txt">n.txt</a></p><p>Two</p>'));
    await e.run('undo');
    assert.equal(sorted(await e.html()), sorted(file));
    return e;
  },
  async 'keeps a recording out of bold text, and a quote does not light Italic'(b) {
    for (const [html, expected] of [
      ['<ol><li>Two words</li></ol>', '<ol><li>Two# words</li></ol>'],
      ['<ol><li><b>Two words</b></li></ol>', '<ol><li><b>Two</b>#<b> words</b></li></ol>'],
      ['<blockquote><p>Two <i>words</i></p></blockquote>', '<blockquote><p>Two</p>#<p>&nbsp;<i>words</i></p></blockquote>'],
    ]) {
      const e = await open(b);
      await movies(e);
      await e.send({ type: 'setHTML', html, document: 1 });
      await e.cell('Two', 3);
      await e.send({ type: 'addImages', images: [{ id: 'r', kind: 'audio', preview: null }] });
      await e.send({ type: 'imageDone', id: 'r', url: 'http://movies.test/a.m4a', alt: '' });
      await e.page.waitForTimeout(80);
      assert.equal((await e.html()).replace(/<figure.*<\/figure>/, '#').replace('<p> ', '<p>&nbsp;'), expected);
      const caret = () => e.page.evaluate(() => {
        const { anchorNode, anchorOffset } = getSelection();
        const range = document.createRange();
        range.setStart(document.querySelector('.editora-content'), 0);
        range.setEnd(anchorNode, anchorOffset);
        return range.toString().trimStart();
      });
      assert.equal(await caret(), 'Two');
      await e.page.tap('.editora-content figure', { position: { x: 4, y: 4 } });
      await e.until(({ media }) => media);
      await e.run('removeMedia');
      assert.equal(await caret(), 'Two');
      await e.run('undo');
      await e.run('undo');
      assert.equal(await e.html(), html);
      if (html.includes('quote')) {
        await e.cell('Two', 1);
        assert.equal((await e.until(({ blockquote }) => blockquote)).italic, false);
        await e.cell('words', 1);
        await e.until(({ italic }) => italic);
        return e;
      }
      assert.deepEqual(e.errors, []);
      await e.close();
    }
  },
  async 'writes nothing while a video is selected'(b) {
    const e = await open(b);
    await movies(e);
    const html = `<p>One</p><figure class="rte-media" data-align="left" style="display: table; max-width: 100%; margin: 1em auto 1em 0px;"><video src="${MOVIE}" controls="" width="160" height="90"></video></figure><p>Two</p>`;
    await e.send({ type: 'setHTML', html, document: 1 });
    await e.page.tap('.editora-content p:last-child');
    await e.page.tap('.editora-content figure', { position: { x: 4, y: 4 } });
    await e.until(({ media }) => media);
    // As an iPhone does: its keyboard goes on writing in a text that has lost the focus.
    for (const focused of [false, true]) {
      if (focused) await e.page.evaluate(() => document.querySelector('.editora-content').focus());
      await e.page.keyboard.type('x');
      await e.page.keyboard.press('Enter');
      await e.page.waitForTimeout(50);
      assert.equal((await e.html()).replace(/<figure.*figure>/, '#'), '<p>One</p>#<p>Two</p>');
      assert.ok((await e.state()).media);
    }
    await e.page.keyboard.press('Backspace');
    await e.page.waitForTimeout(50);
    assert.equal((await e.html()).replace(/<figure.*figure>/, '#'), '<p>One</p><p>Two</p>');
    await e.run('undo');
    await e.page.tap('.editora-content p:last-child');
    await e.page.keyboard.type('x');
    assert.match(await e.html(), /video.*x/);
    return e;
  },
  async 'suggests another video or file as one change'(b) {
    const start = `<p>One</p><figure class="rte-media" data-align="left" style="display: table; max-width: 100%; margin: 1em auto 1em 0px;"><video src="${MOVIE}" controls="" width="160" height="90"></video></figure><p><a class="rte-file" href="https://files.test/r.pdf">r.pdf</a></p><p>Two</p>`;
    const e = await open(b, { trackChanges: { author: 'You', enabled: true } });
    await movies(e);
    await e.send({ type: 'setHTML', html: start, document: 1 });
    await e.page.waitForTimeout(100);
    const swap = async (selector, kind, value) => {
      await e.page.tap(selector);
      await e.send({ type: 'holdImage', id: kind, kind });
      await e.send({ type: 'replaceMedia', id: kind, item: { id: kind, kind, preview: null, name: 'r.pdf' }, url: value });
      await e.page.waitForTimeout(80);
    };
    await swap('.editora-content figure:has(video)', 'video', 'http://movies.test/dog.mp4');
    assert.equal((await e.until(({ changeCount }) => changeCount)).changeCount, 1);
    await swap('.rte-file', 'file', 'https://files.test/new.pdf');
    assert.equal((await e.until(({ changeCount }) => changeCount > 1)).changeCount, 2);
    const both = await e.html();
    await e.run('rejectAllChanges');
    assert.match(await e.html(), /cat\.mp4[^]*r\.pdf/);
    assert.doesNotMatch(await e.html(), /dog|new\.pdf|data-track/);
    await e.send({ type: 'setHTML', html: both, document: 2 });
    await e.run('acceptAllChanges');
    assert.match(await e.html(), /dog\.mp4[^]*new\.pdf/);
    assert.doesNotMatch(await e.html(), /cat\.mp4|\/r\.pdf|data-track/);
    return e;
  },
  async 'plays a video over the text, and leaves the document as it was'(b) {
    const e = await open(b);
    await movies(e);
    await e.run('insertVideo', { url: MOVIE, width: 1600, height: 900 });
    const before = await e.html();
    await e.page.tap('.editora-content figure:has(video)');
    await e.run('playMedia');
    assert.equal((await e.state()).playing, true);
    assert.equal(await e.page.locator('.player-stage video').getAttribute('src'), MOVIE);
    assert.equal(await e.page.locator('editora-editor').getAttribute('aria-hidden'), 'true');
    await e.page.tap('.player-stage');
    assert.equal((await e.state()).playing, true);
    await e.run('stopMedia');
    const state = await e.state();
    assert.deepEqual([state.playing, state.media?.kind, await e.page.locator('.player-stage').count()], [false, 'video', 0]);
    assert.equal(await e.html(), before);
    await e.run('playMedia');
    await e.send({ type: 'configure', options: { editable: false } });
    assert.equal((await e.state()).playing, false);
    return e;
  },
  async 'makes the player of a YouTube or Vimeo address, as the web editor does'(b) {
    const e = await open(b);
    await e.run('insertVideo', { url: 'https://youtu.be/dQw4w9WgXcQ?t=43' });
    await e.page.tap('.editora-content figure');
    const { media } = await e.state();
    assert.deepEqual([media.kind, media.url, media.size, media.description], ['player', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=43', 'full', 'YouTube video']);
    const html = await e.html();
    assert.match(html, /<figure class="rte-media rte-embed" data-provider="youtube"[^>]*><iframe [^>]*src="https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?start=43"/);
    assert.match(html, /data-editora-embed="true"/);
    await e.send({ type: 'setHTML', html, document: 1 });
    assert.equal(await e.html(), html);
    // Typing does not take it out.
    await e.cell('Hello', 5);
    await e.page.keyboard.type('!');
    assert.match(await e.html(), /<iframe/);
    await e.send({ type: 'configure', options: { editable: false } });
    await e.page.tap('.editora-content figure');
    assert.equal((await e.messages('link')).at(-1).url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=43');
    await e.send({ type: 'configure', options: { editable: true } });
    await e.run('insertVideo', { url: 'https://vimeo.com/76979871/abcdef0123' });
    await e.page.tap('[data-provider="vimeo"]');
    assert.equal((await e.state()).media.url, 'https://vimeo.com/76979871/abcdef0123');
    // The page loads no other page into itself, and says so.
    e.errors.splice(0, e.errors.length, ...e.errors.filter((error) => !/fram|content security/i.test(error)));
    return e;
  },
  async 'refuses the address of a video or a file that is not safe'(b) {
    const e = await open(b);
    for (const url of ['javascript:alert(1)', 'file:///a.mp4', 'data:text/html,x']) {
      await e.run('insertVideo', { url });
      await e.run('insertFile', { url, name: 'a' });
    }
    assert.equal((await e.messages('error')).length, 6);
    assert.equal(await e.html(), '<p>Hello world</p>');
    return e;
  },
  async 'adds a file as a link with a name, and renames it'(b) {
    const e = await open(b);
    await e.select(5, 5);
    await e.send({ type: 'addImages', images: [{ id: 'f', kind: 'file', preview: null, name: 'Report <1>.pdf', size: 2400000, type: 'application/pdf' }] });
    await e.page.waitForTimeout(60);
    assert.equal(await e.html(), '<p>Hello</p><p> world</p>');
    await e.page.tap('[data-rte-media-pending]');
    assert.deepEqual([(await e.state()).media.kind, (await e.state()).media.name], ['file', 'Report <1>.pdf']);
    await e.send({ type: 'imageFailed', id: 'f' });
    assert.equal((await e.state()).media.status, 'failed');
    await e.send({ type: 'imageDone', id: 'f', url: 'https://files.test/r.pdf', alt: '' });
    await e.page.waitForTimeout(80);
    const html = await e.html();
    assert.equal(sorted(html), sorted('<p>Hello</p><p><a class="rte-file" href="https://files.test/r.pdf" data-file-size="2400000" data-file-type="application/pdf">Report &lt;1&gt;.pdf</a></p><p> world</p>'));
    let { media } = await e.state();
    assert.deepEqual([media.kind, media.url, media.name, media.bytes, media.status], ['file', 'https://files.test/r.pdf', 'Report <1>.pdf', 2400000, 'ready']);
    await e.run('updateMedia', { name: 'Year report' });
    ({ media } = await e.state());
    assert.equal(media.name, 'Year report');
    await e.run('updateMedia', { name: '  ' });
    assert.match(await e.html(), />Year report</);
    await e.send({ type: 'setHTML', html, document: 1 });
    assert.equal(await e.html(), html);
    await e.send({ type: 'configure', options: { editable: false } });
    await e.page.tap('.rte-file');
    assert.equal((await e.messages('link')).at(-1).url, 'https://files.test/r.pdf');
    return e;
  },
  async 'shows the first picture of a video, and lets none in the document start by itself'(b) {
    const e = await open(b);
    await movies(e);
    await e.send({ type: 'setHTML', html: `<figure class="rte-media"><video src="${MOVIE}" controls autoplay></video></figure><p>x</p>`, document: 1 });
    const [paused, time, apple] = await e.page.evaluate(() => {
      const video = document.querySelector('.editora-content video');
      let stopped = 0;
      video.pause = () => (stopped += 1);
      video.dispatchEvent(new Event('play'));
      let at = 0;
      Object.defineProperties(video, { paused: { value: true }, currentTime: { get: () => at, set: (value) => (at = value) } });
      video.dispatchEvent(new Event('loadedmetadata'));
      return [stopped, at, document.documentElement.classList.contains('apple')];
    });
    assert.deepEqual([paused, time], [1, apple ? 0 : 0.001]);
    return e;
  },
  async 'suggests the new name of a file as one change, and just renames one that is a suggestion itself'(b) {
    const file = '<p>One</p><p><a class="rte-file" href="https://files.test/r.pdf">Editora report.pdf</a></p>';
    const track = { author: 'Ana', enabled: true };
    let e = await open(b, { html: file, trackChanges: track });
    const names = () => e.page.evaluate(() => Array.from(document.querySelectorAll('.rte-file'), (a) => [a.textContent, a.closest('[data-track-change]')?.getAttribute('data-track-change') ?? null]));
    await e.page.tap('.rte-file');
    await e.run('updateMedia', { name: 'Year report.pdf' });
    assert.deepEqual(await names(), [['Editora report.pdf', 'delete'], ['Year report.pdf', 'insert']]);
    assert.equal((await e.state()).media.name, 'Year report.pdf');
    // Its own suggestion by now.
    await e.run('updateMedia', { name: 'Final report.pdf' });
    assert.deepEqual(await names(), [['Editora report.pdf', 'delete'], ['Final report.pdf', 'insert']]);
    await e.run('undo');
    assert.deepEqual((await names())[1], ['Year report.pdf', 'insert']);
    await e.run('acceptAllChanges');
    assert.deepEqual(await names(), [['Year report.pdf', null]]);
    await e.run('undo');
    await e.run('rejectAllChanges');
    assert.equal(await e.html(), file);
    await e.close();

    for (const [author, count] of [['Bob', 2], ['Ana', 1]]) {
      e = await open(b, { html: '<p>One</p><p>Two</p>', trackChanges: track });
      await e.select(3, 3);
      await e.run('insertFile', { url: 'https://files.test/r.pdf', name: 'Editora report.pdf' });
      await e.send({ type: 'setHTML', html: (await e.html()).replaceAll('"Ana"', `"${author}"`), document: 1 });
      await e.page.tap('.rte-file');
      await e.run('updateMedia', { name: 'Year report.pdf' });
      assert.equal((await names()).length, count, author);
      assert.equal((await e.state()).media.name, 'Year report.pdf');
      assert.equal((await e.state()).change.object, 'file');
      if (author === 'Ana') {
        await e.run('undo');
        assert.deepEqual((await names()).map(([name]) => name), ['Editora report.pdf']);
        await e.run('redo');
        await e.run('rejectAllChanges');
        assert.equal(await e.html(), '<p>One</p><p>Two</p>');
        return e;
      }
    }
    return e;
  },
  async 'moves and deletes a file, and selects it first when deleting beside it'(b) {
    const file = '<p><a class="rte-file" href="https://files.test/r.pdf">r.pdf</a></p>';
    const e = await open(b, { html: `<p>One</p>${file}<p>Two</p>` });
    await e.page.tap('.rte-file');
    const state = await e.state();
    assert.deepEqual([state.focused, state.media.canMoveUp, state.media.canMoveDown], [false, true, true]);
    await e.run('moveMediaDown');
    assert.equal(sorted(await e.html()).replace('<p><br></p>', ''), sorted(`<p>One</p><p>Two</p>${file}`));
    await e.run('undo');
    await e.cell('Two', 0);
    await e.page.keyboard.press('Backspace');
    assert.equal((await e.state()).media?.kind, 'file');
    assert.equal(sorted(await e.html()), sorted(`<p>One</p>${file}<p>Two</p>`));
    await e.run('removeMedia');
    assert.equal(await e.html(), '<p>One</p><p>Two</p>');
    await e.run('undo');
    // With the caret behind its name, no letter of the name goes.
    await e.cell('r.pdf', 5);
    await e.page.keyboard.press('Backspace');
    assert.equal((await e.state()).media?.kind, 'file');
    assert.match(await e.html(), />r\.pdf</);
    // In a line of text, it is a word like others: the text beside it can be edited.
    await e.send({ type: 'setHTML', html: '<p>See <a class="rte-file" href="https://files.test/r.pdf">r.pdf</a> today</p>', document: 1 });
    await e.cell(' today', 6);
    await e.page.keyboard.press('Backspace');
    assert.match(await e.html(), /<\/a> toda<\/p>/);
    return e;
  },
  async 'tracks a video and a file that are added'(b) {
    const e = await open(b, TRACKED);
    await movies(e);
    const start = await e.html();
    await e.select(11, 11);
    await e.run('insertVideo', { url: MOVIE, width: 1600, height: 900 });
    await e.page.tap('.editora-content figure:has(video)');
    assert.deepEqual([(await e.state()).change?.kind, (await e.state()).change?.object], ['insert', 'video']);
    await e.run('insertFile', { url: 'https://files.test/r.pdf', name: 'r.pdf' });
    await e.page.tap('.rte-file');
    assert.deepEqual([(await e.state()).media?.kind, (await e.state()).change?.kind], ['file', 'insert']);
    await e.run('rejectAllChanges');
    assert.equal(await e.html(), start);
    await e.run('insertFile', { url: 'https://files.test/r.pdf', name: 'r.pdf' });
    await e.run('acceptAllChanges');
    assert.match(sorted(await e.html()), new RegExp(sorted('<a class="rte-file" href="https://files.test/r.pdf">')));
    assert.doesNotMatch(await e.html(), /rte-track/);
    return e;
  },
  async 'keeps a video and a file on their way through undo, and drops one that is cancelled'(b) {
    const e = await open(b);
    await movies(e);
    await e.select(11, 11);
    await e.page.keyboard.type('!');
    await e.send({ type: 'addImages', images: [{ id: 'v', kind: 'video', preview: null, name: 'a.mp4' }, { id: 'f', kind: 'file', preview: null, name: 'b.pdf' }] });
    await e.run('undo');
    assert.equal((await e.state()).uploading, 2);
    await e.page.tap('[data-kind="video"]');
    await e.run('removeMedia');
    assert.equal((await e.messages('imageCancelled')).at(-1).id, 'v');
    await e.send({ type: 'imageDone', id: 'f', url: 'https://files.test/b.pdf', alt: '' });
    await e.page.waitForTimeout(80);
    assert.match(await e.html(), />b\.pdf</);
    assert.doesNotMatch(await e.html(), /video|pending/);
    return e;
  },
  async 'indents and outdents a list item'(b) {
    const e = await open(b, { html: '<ul><li>One</li><li>Two</li></ul>' });
    await e.select(1, 1, '.editora-content li:nth-child(2)');
    await e.run('indent');
    assert.match(await e.html(), /<li>One<ul><li>Two<\/li><\/ul><\/li>/);
    await e.run('outdent');
    assert.equal(await e.html(), '<ul><li>One</li><li>Two</li></ul>');
    return e;
  },
  async 'changes its options without touching the text'(b) {
    const e = await open(b, { label: 'Note' });
    const content = e.page.locator('.editora-content');
    assert.equal(await content.getAttribute('aria-label'), 'Note');
    await e.select(11, 11);
    await e.page.keyboard.type('!');
    await e.send({ type: 'configure', options: { theme: 'dark', label: 'Memo', placeholder: 'Type here', css: '.editora-content { color: rgb(1, 2, 3); }', fontScale: 1.5 } });
    assert.equal(await e.html(), '<p>Hello world!</p>');
    assert.equal(await content.getAttribute('aria-label'), 'Memo');
    assert.equal(await content.getAttribute('data-placeholder'), 'Type here');
    assert.equal(await content.evaluate((node) => getComputedStyle(node).color), 'rgb(1, 2, 3)');
    assert.equal(await content.evaluate((node) => getComputedStyle(node).fontSize), '24px');
    assert.equal(await e.page.locator('.editora-theme-dark').count(), 1);
    for (const editable of [false, true]) {
      await e.send({ type: 'configure', options: { editable } });
      assert.equal(await content.getAttribute('aria-label'), 'Memo');
    }
    await e.send({ type: 'configure', options: { css: '' } });
    const [red, green, blue] = (await content.evaluate((node) => getComputedStyle(node).color)).match(/\d+/g).map(Number);
    assert.ok(red > 200 && green > 200 && blue > 200, `dark theme text is light: ${red} ${green} ${blue}`);
    await e.run('undo');
    assert.equal(await e.html(), '<p>Hello world</p>');
    return e;
  },
  async 'keeps the formatting of pasted text and drops what came with it'(b) {
    const e = await open(b);
    await e.select(5, 5);
    await e.paste('<meta charset="utf-8"><b style="font-weight:normal" id="docs-internal-guid-1"><span style="font-size:11pt;font-weight:700;color:#000">bold</span></b>', 'bold');
    assert.match(await e.html(), /^<p>Hello<(b|strong)>bold<\/\1> world<\/p>$/);
    await e.run('undo');
    assert.equal(await e.html(), '<p>Hello world</p>');
    await e.paste('<p onclick="x()">One<script>1</script></p><ul><li>Two</li></ul>', 'One\nTwo');
    const html = await e.html();
    assert.match(html, /One/);
    assert.match(html, /<li>Two/);
    assert.doesNotMatch(html, /script|onclick/);
    return e;
  },
  async 'tracks pasted formatting, and rejecting it restores the text'(b) {
    const e = await open(b, { trackChanges: { author: 'Ana', enabled: true } });
    await e.select(5, 5);
    await e.paste('<b>bold</b> and <i>italic</i>', 'bold and italic');
    assert.match(await e.html(), /data-track-change="insert"[^>]*>.*<(b|strong)>bold/);
    await e.run('rejectAllChanges');
    assert.equal(await e.html(), '<p>Hello world</p>');
    return e;
  },
  async 'runs each paragraph the way its text does'(b) {
    const e = await open(b, { html: '<p>Hello</p><p>שלום עולם</p>' });
    const start = (n) => e.page.evaluate((i) => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelectorAll('.editora-content p')[i]);
      return range.getBoundingClientRect().left;
    }, n);
    assert.ok((await start(0)) < 40);
    assert.ok((await start(1)) > 200);
    return e;
  },
  async 'tells the app when the page fails'(b) {
    const e = await open(b);
    await e.page.evaluate(() => setTimeout(() => { throw new Error('broken'); }));
    await e.page.waitForTimeout(60);
    assert.match((await e.messages('error'))[0].message, /broken/);
    e.errors.length = 0;
    return e;
  },
  async 'inserts a table of the size asked for, and undoes it'(b) {
    const e = await open(b);
    await e.select(5, 5);
    await e.run('insertTable', { rows: 2, columns: 3 });
    assert.equal(grid(await e.html()), '[H H H][. . .]');
    assert.match(await e.html(), /^<p>Hello<\/p><table.*<\/table><p> world<\/p>$/);
    let { table } = await e.state();
    assert.deepEqual([table.row, table.column, table.rows, table.columns, table.headerRow, table.headerColumn], [1, 1, 2, 3, true, false]);
    // Drawn bold, but nobody made it bold.
    assert.equal((await e.state()).bold, false);
    await e.page.keyboard.type('Name');
    assert.equal(grid(await e.html()), '[H:Name H H][. . .]');
    await e.run('undo');
    await e.run('undo');
    assert.equal(await e.html(), '<p>Hello world</p>');
    await e.run('insertTable', { rows: 1, columns: 1, headerRow: false });
    assert.equal(grid(await e.html()), '[.]');
    return e;
  },
  async 'puts a table in an empty document with a line below it, and never one in another'(b) {
    const e = await open(b, { html: '' });
    await e.send({ type: 'focus' });
    await e.run('insertTable', { rows: 2, columns: 2 });
    await e.run('insertTable', { rows: 2, columns: 1 });
    const html = await e.html();
    assert.equal((html.match(/<table/g) ?? []).length, 2);
    assert.doesNotMatch(html, /<t[dh][^>]*>(?:(?!<\/t[dh]>).)*<table/);
    assert.match(html, /<p><br><\/p>$/);
    return e;
  },
  async 'goes from cell to cell, and adds a row past the last one'(b) {
    const e = await open(b, { html: TABLE });
    await e.cell('d');
    await e.run('previousCell');
    await e.page.keyboard.type('1');
    await e.run('nextCell');
    await e.page.keyboard.type('2');
    assert.equal(grid(await e.html()), '[H:a H:b][.:c1 .:d2]');
    await e.run('nextCell');
    await e.page.keyboard.type('new');
    assert.equal(grid(await e.html()), '[H:a H:b][.:c1 .:d2][.:new .]');
    return e;
  },
  async 'adds and deletes rows and columns, each one step to undo'(b) {
    const e = await open(b, { html: TABLE });
    const step = async (at, command, result, position) => {
      await e.cell(at);
      await e.run(command);
      assert.equal(grid(await e.html()), result, command);
      if (position) {
        const { table } = await e.state();
        assert.deepEqual([table.row, table.column], position, command);
      }
      await e.run('undo');
      assert.equal(grid(await e.html()), '[H:a H:b][.:c .:d]', `undo ${command}`);
    };
    await step('c', 'addRowBelow', '[H:a H:b][.:c .:d][. .]', [3, 1]);
    await step('d', 'addRowAbove', '[H:a H:b][. .][.:c .:d]', [2, 2]);
    await step('a', 'addRowBelow', '[H:a H:b][. .][.:c .:d]', [2, 1]);
    await step('a', 'addColumnRight', '[H:a H H:b][.:c . .:d]', [1, 2]);
    await step('d', 'addColumnLeft', '[H:a H H:b][.:c . .:d]', [2, 2]);
    await step('c', 'deleteRow', '[H:a H:b]', [1, 1]);
    await step('a', 'deleteRow', '[.:c .:d]', [1, 1]);
    await step('b', 'deleteColumn', '[H:a][.:c]', [1, 1]);
    await step('d', 'deleteTable', '');
    return e;
  },
  async 'deletes the table with its last row or column'(b) {
    const e = await open(b, { html: `${TABLE}<p>End</p>` });
    await e.cell('c');
    await e.run('deleteColumn');
    await e.run('deleteColumn');
    assert.equal(await e.html(), '<p>End</p>');
    assert.equal((await e.state()).table, null);
    return e;
  },
  async 'turns the header row and the header column on and off'(b) {
    const e = await open(b, { html: TABLE });
    await e.cell('d');
    await e.run('toggleHeaderColumn');
    assert.equal(grid(await e.html()), '[H:a H:b][H:c .:d]');
    let { table } = await e.state();
    assert.deepEqual([table.headerRow, table.headerColumn, table.row, table.column], [true, true, 2, 2]);
    await e.run('toggleHeaderRow');
    assert.equal(grid(await e.html()), '[H:a .:b][H:c .:d]');
    assert.doesNotMatch(await e.html(), /thead/);
    await e.run('toggleHeaderColumn');
    assert.equal(grid(await e.html()), '[.:a .:b][.:c .:d]');
    await e.run('toggleHeaderRow');
    assert.equal(await e.html(), await e.loaded(TABLE));
    return e;
  },
  async 'merges and splits cells, and keeps their text'(b) {
    const e = await open(b, { html: rows('abc', 'def', 'ghi') });
    await e.cell('e');
    await e.run('mergeRight');
    assert.equal(grid(await e.html()), '[.:a .:b .:c][.:d .:e/f*2x1][.:g .:h .:i]');
    let { table } = await e.state();
    // The one below is only half as wide.
    assert.deepEqual([table.canSplit, table.canMergeDown, table.canMergeRight], [true, false, false]);
    await e.cell('h');
    await e.run('mergeRight');
    await e.cell('e');
    await e.run('mergeDown');
    assert.equal(grid(await e.html()), '[.:a .:b .:c][.:d .:e/f/h/i*2x2][.:g]');
    // Rows and columns through a merged cell make it larger.
    await e.cell('d');
    await e.run('addRowBelow');
    assert.equal(grid(await e.html()), '[.:a .:b .:c][.:d .:e/f/h/i*2x3][.][.:g]');
    await e.run('undo');
    await e.cell('e');
    await e.run('splitCell');
    assert.equal(grid(await e.html()), '[.:a .:b .:c][.:d .:e/f/h/i .][.:g . .]');
    return e;
  },
  async 'does not break a table when deleting at the edge of a cell or beside it'(b) {
    const e = await open(b, { html: `<p>Above</p>${TABLE}<p>Below</p>` });
    const start = await e.html();
    await e.cell('d', 0);
    await e.page.keyboard.press('Backspace');
    assert.equal(await e.html(), start);
    await e.cell('c', 1);
    await e.page.keyboard.press('Delete');
    assert.equal(await e.html(), start);
    await e.cell('Below', 0);
    await e.page.keyboard.press('Backspace');
    assert.equal(await e.html(), start);
    // The caret went into the last cell.
    await e.page.keyboard.type('!');
    assert.equal(grid(await e.html()), '[H:a H:b][.:c .:d!]');
    await e.page.keyboard.press('Backspace');
    await e.page.keyboard.press('Backspace');
    assert.equal(grid(await e.html()), '[H:a H:b][.:c .]');
    await e.page.keyboard.press('Backspace');
    assert.equal(grid(await e.html()), '[H:a H:b][.:c .]');
    // Two lines in a cell are still joined.
    await e.cell('c', 1);
    await e.page.keyboard.press('Enter');
    await e.page.keyboard.type('x');
    assert.equal(grid(await e.html()), '[H:a H:b][.:c/x .]');
    await e.page.keyboard.press('Backspace');
    await e.page.keyboard.press('Backspace');
    assert.equal(grid(await e.html()), '[H:a H:b][.:c .]');
    return e;
  },
  async 'keeps a table whole when a keyboard deletes across its edges by selecting them'(b) {
    for (const extra of [{}, TRACKED]) {
      const e = await open(b, { html: `<p>Above</p>${TABLE}<p>Below</p><p>End</p>`, ...extra });
      const start = await e.html();
      // As Google's keyboard does it: from the end of the text before to the caret.
      const across = async (from, to) => {
        await e.page.evaluate(([f, t]) => {
          const content = document.querySelector('.editora-content');
          content.focus();
          const texts = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
          const nodes = {};
          for (let node = texts.nextNode(); node; node = texts.nextNode()) nodes[node.data] ??= node;
          document.getSelection().setBaseAndExtent(nodes[f], f.length, nodes[t], 0);
        }, [from, to]);
        await e.page.waitForTimeout(40);
        await e.page.keyboard.press('Backspace');
        await e.page.waitForTimeout(40);
        assert.equal(await e.html(), start, `${from} | ${to}`);
      };
      await across('c', 'd');
      await across('b', 'c');
      await across('Above', 'a');
      await across('d', 'Below');
      await e.page.keyboard.type('!');
      assert.match(await e.html(), /d(<[^>]+>)*!/);
      await e.close();
    }
    return open(b);
  },
  async 'tracks changes to a table, and takes them back'(b) {
    const e = await open(b, { html: `<p>Hello world</p>${TABLE}<p>End</p>`, ...TRACKED });
    const start = await e.html();
    for (const [at, command] of [['c', 'addRowBelow'], ['c', 'addColumnRight'], ['c', 'deleteRow'], ['d', 'deleteColumn'], ['c', 'mergeRight'], ['c', 'toggleHeaderRow'], ['c', 'deleteTable']]) {
      await e.cell(at);
      await e.run(command);
      assert.ok((await e.state()).changeCount > 0, `${command} is a suggestion`);
      if (command === 'addRowBelow') assert.deepEqual([(await e.state()).change?.kind, (await e.state()).change?.object], ['insert', 'row']);
      await e.run('rejectAllChanges');
      assert.equal(await e.html(), start, `reject ${command}`);
    }
    await e.cell('Hello', 5);
    await e.run('insertTable', { rows: 2, columns: 2 });
    await e.page.keyboard.type('x');
    await e.run('nextCell');
    await e.page.keyboard.type('y');
    await e.run('nextCell');
    // It split a paragraph, so it is more than something added.
    const { change } = await e.state();
    assert.deepEqual([change.kind, change.object, change.text], ['block', 'table', 'x, y']);
    await e.run('rejectAllChanges');
    assert.equal(await e.html(), start, 'reject insertTable');
    await e.cell('c');
    await e.run('addRowBelow');
    await e.page.keyboard.type('new');
    await e.run('acceptAllChanges');
    assert.equal(grid(await e.html()), '[H:a H:b][.:c .:d][.:new .]');
    return e;
  },
  async 'makes a column wider by its handle, one step to undo, and nothing else'(b) {
    const e = await open(b, { html: `<p>One</p>${TABLE}<p>End</p>` });
    const start = await e.html();
    assert.equal(await handles(e), 0);
    await e.cell('a');
    assert.equal(await handles(e), 2);
    const [first, second] = await shown(e);
    await pull(e, 'column', 60);
    near(await shown(e), [first + 60, second]);
    near(widths(await e.html()), [first + 60, second, first + 60, second]);
    let state = await e.state();
    assert.deepEqual([state.focused, state.table.column, state.table.columnWidth, state.table.sized], [true, 1, state.table.columnWidth, true]);
    await pull(e, 'column', -300);
    near(await shown(e), [48, second]);
    await e.run('undo');
    near(await shown(e), [first + 60, second]);
    await e.run('undo');
    assert.equal(await e.html(), start);
    // A tap on it changes nothing.
    await e.cell('d');
    await pull(e, 'column', 1);
    assert.equal(await e.html(), start);
    await e.cell('End');
    assert.equal(await handles(e), 0);
    await e.cell('d');
    await e.send({ type: 'blur' });
    await e.page.waitForTimeout(60);
    assert.equal(await handles(e), 0);
    return e;
  },
  async 'breaks no word of the other columns when one is sized'(b) {
    const words = ['Saturday', 'Wednesday', 'Illinois', 'Mississippi', 'Lift', 'Kilimanjaro'];
    for (let at = 0; at < words.length; at += 3) {
      const [one, two, three] = words.slice(at);
      const e = await open(b, { html: rows('abc').replace('>a<', `>${one}<`).replace('>b<', `>${two}<`).replace('>c<', `>${three}<`) });
      const height = () => e.page.evaluate(() => document.querySelector('.editora-content tr').getBoundingClientRect().height);
      const before = await height();
      await e.cell(three);
      await e.run('widenColumn');
      assert.equal(await height(), before);
      await e.close();
    }
    return open(b);
  },
  async 'follows the finger in a full table, which then scrolls'(b) {
    const e = await open(b, { html: rows(...['abc', 'def']).replace('>b<', '>a long line of text that has to wrap in this column<') });
    await e.cell('a');
    const start = await shown(e);
    await pull(e, 'column', 150);
    near(await shown(e), [start[0] + 150, start[1], start[2]]);
    const [page, room, inner] = await e.page.evaluate(() => [document.documentElement.scrollWidth, document.querySelector('table').clientWidth, document.querySelector('table').scrollWidth]);
    assert.ok(page <= 390 && inner > room + 50, `${page} ${room} ${inner}`);
    // The handle goes with the column.
    await e.cell('c');
    await e.page.evaluate(() => (document.querySelector('table').scrollLeft = 0));
    await e.page.waitForTimeout(80);
    assert.equal(await e.page.evaluate(() => document.querySelector('.table-handle-column').hidden), true);
    await e.run('fitTable');
    const fitted = await e.page.evaluate(() => [document.querySelector('table').clientWidth, document.querySelector('table').scrollWidth]);
    assert.ok(fitted[0] === fitted[1] && fitted[0] > 330, String(fitted));
    return e;
  },
  async 'makes the whole table larger and smaller by its corner'(b) {
    const e = await open(b, { html: TABLE });
    await e.cell('a');
    const [first, second] = await shown(e);
    await pull(e, 'corner', 100);
    const large = await shown(e);
    assert.ok(Math.abs(large[0] + large[1] - first - second - 100) < 3 && Math.abs(large[0] - large[1]) < 4, String(large));
    assert.match(await e.html(), /<table[^>]*style="width: \d+px/);
    await pull(e, 'corner', -300);
    near(await shown(e), [48, 48]);
    await e.run('resetTableSize');
    assert.equal(await e.html(), await e.loaded(TABLE));
    assert.equal((await e.state()).table.sized, false);
    return e;
  },
  async 'sizes a column and the table by command'(b) {
    const e = await open(b, { html: TABLE });
    await e.cell('d');
    const [first, second] = await shown(e);
    await e.run('widenColumn');
    near(await shown(e), [first, second + 24]);
    await e.run('narrowColumn');
    await e.run('narrowColumn');
    near(await shown(e), [first, Math.max(48, second - 24)]);
    await e.run('setColumnWidth', { width: 120 });
    assert.equal((await e.state()).table.columnWidth, 120);
    await e.run('setColumnWidth', { width: 5000 });
    assert.ok((await shown(e))[1] < 360);
    await e.page.keyboard.type('!');
    assert.match(grid(await e.html()), /d!|!d/);
    await e.run('setColumnWidth', {});
    assert.match((await e.messages('error'))[0].message, /setColumnWidth/);
    return e;
  },
  async 'steps from the width a column has, also when that is wider than the screen'(b) {
    const e = await open(b, { html: '<table><tbody><tr><td style="width: 700px;"><p>a</p></td><td style="width: 90px;"><p>b</p></td></tr></tbody></table>' });
    await e.cell('a');
    await e.run('narrowColumn');
    near(await shown(e), [676, 90]);
    await e.run('undo');
    await e.run('widenColumn');
    near(await shown(e), [700, 90]);
    return e;
  },
  async 'has left and right where they are seen in a table from right to left'(b) {
    const e = await open(b, { html: `<div dir="rtl">${rows('abc', 'def')}</div>` });
    const seen = () => e.page.evaluate(() => [...document.querySelector('.editora-content tr').cells].sort((one, two) => one.getBoundingClientRect().left - two.getBoundingClientRect().left).map(({ textContent }) => textContent.trim() || '-').join(''));
    assert.equal(await seen(), 'cba');
    await e.cell('b');
    await e.run('addColumnLeft');
    assert.equal(await seen(), 'c-ba');
    await e.run('undo');
    await e.cell('b');
    await e.run('addColumnRight');
    assert.equal(await seen(), 'cb-a');
    await e.run('undo');
    await e.cell('a');
    assert.equal((await e.state()).table.canMergeRight, false);
    await e.cell('b');
    assert.equal((await e.state()).table.canMergeRight, true);
    await e.run('mergeRight');
    assert.equal(await seen(), 'cab');
    await e.cell('c');
    const before = (await shown(e)).at(-1);
    await pull(e, 'column', -40);
    near([(await shown(e)).at(-1)], [before + 40]);
    return e;
  },
  async 'leaves a tap beside a handle to the text there'(b) {
    const e = await open(b, { html: `<p>${'word '.repeat(30)}</p>${TABLE}<p>${'below '.repeat(30)}</p>` });
    const where = () => e.page.evaluate(() => document.getSelection().focusNode.data?.slice(0, 5));
    for (const [handle, y, text] of [['column', 4, 'word '], ['corner', 40, 'below']]) {
      await e.cell('a');
      const box = await e.page.locator(`.table-handle-${handle}`).boundingBox();
      await e.page.mouse.click(box.x + 22, box.y + (handle === 'column' ? 30 : 12));
      await e.page.waitForTimeout(60);
      assert.equal(await where(), 'a');
      await e.page.mouse.click(box.x + 22, box.y + y);
      await e.page.waitForTimeout(60);
      assert.equal(await where(), text);
    }
    return e;
  },
  async 'keeps the widths when rows, columns and cells come and go'(b) {
    const e = await open(b, { html: rows('abc', 'def') });
    await e.cell('a');
    await e.run('setColumnWidth', { width: 100 });
    const [, second, third] = await shown(e);
    await e.run('addRowBelow');
    near(widths(await e.html()).slice(3, 6), [100, second, third]);
    await e.cell('f');
    await e.run('nextCell');
    assert.equal(widths(await e.html()).length, 12);
    await e.cell('a');
    await e.run('addColumnRight');
    near((await shown(e)).filter((_, i) => i !== 1), [100, second, third]);
    assert.ok((await shown(e))[1] >= 48);
    await e.run('undo');
    await e.cell('a');
    await e.run('mergeRight');
    near(widths(await e.html()).slice(0, 1), [100 + second]);
    // The edge of a merged cell is that of its last column.
    await e.run('widenColumn');
    near(widths(await e.html()).slice(0, 2), [100 + second + 24, third]);
    await e.run('splitCell');
    near(await shown(e), [100, second + 24, third]);
    await e.run('deleteColumn');
    near(await shown(e), [second + 24, third]);
    return e;
  },
  async 'shows a table that was made larger in the web editor without a gap'(b) {
    const e = await open(b, { html: `${TABLE.replace('<table', '<table style="width: 340px; height: 300px"')}<p>End</p>` });
    const size = () => e.page.evaluate(() => {
      const table = document.querySelector('table').getBoundingClientRect();
      const last = [...document.querySelectorAll('td')].at(-1).getBoundingClientRect();
      return [Math.round(table.width), Math.round(table.right - last.right), Math.round(table.bottom - last.bottom)];
    });
    const [width, right, bottom] = await size();
    assert.ok(width > 330 && width <= 390 && right < 4 && bottom < 4, `${width} ${right} ${bottom}`);
    assert.match(await e.html(), /height: 300px/);
    // One that was too wide for the phone fills the screen.
    await e.send({ type: 'setHTML', html: TABLE.replace('<table', '<table style="width: 900px"'), document: 2 });
    await e.page.waitForTimeout(60);
    const wide = await size();
    assert.ok(wide[0] <= 390 && wide[0] > 330 && wide[1] < 4, String(wide));
    return e;
  },
  async 'suggests a width, and takes it back'(b) {
    const e = await open(b, { html: TABLE, ...TRACKED });
    const start = await e.html();
    await e.cell('a');
    await pull(e, 'column', 60);
    assert.ok((await e.state()).changeCount > 0);
    await e.run('rejectAllChanges');
    assert.equal(await e.html(), start);
    return e;
  },
  async 'scrolls a wide table by itself, and leaves the page as wide as the screen'(b) {
    const e = await open(b, { html: rows('abcdefghij', 'klmnopqrst') });
    const [page, table, inner] = await e.page.evaluate(() => {
      const t = document.querySelector('table');
      return [document.documentElement.scrollWidth, t.clientWidth, t.scrollWidth];
    });
    assert.ok(page <= 390 && table < 390 && inner > 600, `${page} ${table} ${inner}`);
    await e.cell('j');
    await e.run('nextCell');
    await e.run('previousCell');
    assert.ok((await e.page.evaluate(() => document.querySelector('table').scrollLeft)) > 100);
    return e;
  },
  async 'makes a checklist, ticks it by tap without the keyboard, and undoes that'(b) {
    const e = await open(b, { html: '<p>Milk</p><p>Eggs</p>' });
    await e.cell('Milk', 2);
    await e.run('checklist');
    assert.equal(list(await e.html()), '[ Milk]<p>Eggs</p>');
    let state = await e.state();
    assert.deepEqual([state.checklist, state.checked, state.bulletList], [true, false, false]);
    await e.send({ type: 'blur' });
    await e.box('Milk');
    assert.equal(list(await e.html()), '[xMilk]<p>Eggs</p>');
    assert.equal((await e.state()).focused, false);
    await e.run('undo');
    assert.equal(list(await e.html()), '[ Milk]<p>Eggs</p>');
    // Nor does it move the caret.
    await e.cell('Eggs', 2);
    await e.box('Milk');
    const caret = () => e.page.evaluate(() => `${getSelection().anchorNode.data}@${getSelection().anchorOffset}`);
    assert.equal(await caret(), 'Eggs@2');
    // An iPhone would move it all the same, unless the touch is taken as it begins. One that drags still scrolls.
    if (/Apple/.test(await e.page.evaluate(() => navigator.vendor))) {
      const drag = await e.page.evaluate(() => {
        const item = [...document.querySelectorAll('.editora-content li')].find((li) => li.textContent.includes('Milk'));
        const content = document.querySelector('.editora-content');
        content.style.minHeight = '3000px';
        const { left, top } = item.getBoundingClientRect();
        const fire = (type, y) => {
          const event = new Event(type, { bubbles: true, cancelable: true });
          const touch = { target: item, clientX: left + 10, clientY: top + 12 + y };
          Object.assign(event, { touches: type === 'touchend' ? [] : [touch], changedTouches: [touch] });
          item.dispatchEvent(event);
          return event.defaultPrevented;
        };
        const before = content.innerHTML;
        const taken = fire('touchstart', 0);
        fire('touchmove', -40);
        fire('touchmove', -90);
        fire('touchend', -90);
        const result = { taken, scrolled: scrollY, same: content.innerHTML === before };
        scrollTo(0, 0);
        content.style.minHeight = '';
        return result;
      });
      assert.deepEqual(drag, { taken: true, scrolled: 90, same: true });
    }
    await e.run('undo');
    await e.cell('Milk', 4);
    await e.run('toggleChecked');
    assert.equal((await e.state()).checked, true);
    // A tap on the text is for writing.
    await e.page.tap('.editora-content li p');
    assert.equal(list(await e.html()), '[xMilk]<p>Eggs</p>');
    const html = await e.html();
    await e.send({ type: 'setHTML', html });
    assert.equal(await e.html(), html);
    await e.send({ type: 'configure', options: { editable: false } });
    await e.box('Milk');
    assert.equal(await e.html(), html);
    return e;
  },
  async 'goes on with an unticked item after Enter, and leaves the list from an empty one'(b) {
    for (const native of [false, true]) {
      const e = await open(b, { html: tasks(['Milk', true], ['Eggs']) });
      await e.cell('Milk', 4);
      // Without a key press, as some phone keyboards do it. iPhones send the key.
      if (native && b.browserType().name() === 'chromium') await e.page.evaluate(() => document.execCommand('insertParagraph'));
      else await e.page.keyboard.press('Enter');
      await e.page.keyboard.type('Tea');
      assert.equal(list(await e.html()), '[xMilk][ Tea][ Eggs]');
      await e.cell('Eggs', 4);
      await e.page.keyboard.press('Enter');
      await e.page.keyboard.press('Enter');
      await e.page.keyboard.type('End');
      assert.equal(list(await e.html()), '[xMilk][ Tea][ Eggs]<p>End</p>');
      await e.close();
    }
    return open(b);
  },
  async 'takes an item out of its checklist with Backspace at its start'(b) {
    const e = await open(b, { html: tasks(['Milk', true], ['Eggs'], ['Tea', true]) });
    const start = await e.html();
    await e.cell('Eggs', 0);
    await e.page.keyboard.press('Backspace');
    assert.equal(list(await e.html()), '[xMilk]<p>Eggs</p>[xTea]');
    await e.page.keyboard.type('4 ');
    assert.match(await e.html(), /<p>4 Eggs<\/p>/);
    await e.run('undo');
    await e.run('undo');
    assert.equal(await e.html(), start);
    await e.cell('Milk', 0);
    await e.page.keyboard.press('Backspace');
    assert.equal(list(await e.html()), '<p>Milk</p>[ Eggs][xTea]');
    return e;
  },
  async 'changes the last line when there is no caret yet'(b) {
    const e = await open(b, { html: '<p>One</p><ul><li>Two</li></ul>' });
    await e.run('checklist');
    assert.equal(list(await e.html()), '<p>One</p>[ Two]');
    assert.equal((await e.state()).checklist, true);
    const empty = await open(b, { html: '' });
    await empty.run('checklist');
    // No text yet is reported as an empty document, so what was made shows in what is typed.
    await empty.page.keyboard.type('milk');
    assert.equal(list(await empty.html()), '[ milk]');
    await empty.close();
    return e;
  },
  async 'turns one kind of list into another and back, with nothing of its look in the text'(b) {
    const e = await open(b, { html: tasks(['Milk', true], ['Eggs']) });
    await e.cell('Milk', 2);
    await e.run('orderedList');
    assert.equal(await e.html(), '<ol><li>Milk</li><li>Eggs</li></ol>');
    await e.run('checklist');
    assert.equal(list(await e.html()), '[ Milk][ Eggs]');
    await e.run('bulletList');
    assert.equal(await e.html(), '<ul><li>Milk</li><li>Eggs</li></ul>');
    await e.run('checklist');
    await e.run('checklist');
    assert.equal(await e.html(), '<p>Milk</p><p>Eggs</p>');
    return e;
  },
  async 'colors and highlights the selection, and takes that off again'(b) {
    const e = await open(b);
    await e.select(0, 5);
    await e.run('setTextColor', { color: '#b91c1c' });
    await e.run('setHighlight', { color: '#fef08a' });
    let state = await e.state();
    assert.deepEqual([state.color, state.highlight], ['#b91c1c', '#fef08a']);
    assert.equal(await e.html(), '<p><span style="color: rgb(185, 28, 28); background-color: rgb(254, 240, 138);">Hello</span> world</p>');
    const html = await e.html();
    await e.run('setTextColor', { color: null });
    await e.run('setHighlight', { color: null });
    assert.equal(await e.html(), '<p>Hello world</p>');
    state = await e.state();
    assert.deepEqual([state.color, state.highlight], [null, null]);
    await e.run('undo');
    await e.run('undo');
    assert.equal(await e.html(), html);
    await e.send({ type: 'setHTML', html });
    assert.equal(await e.html(), html);
    await e.run('setTextColor', { color: 'url(x)' });
    assert.match((await e.messages('error')).at(-1).message, /Not a color/);
    return e;
  },
  async 'writes on in a color chosen at the caret, and without it after that'(b) {
    const e = await open(b);
    await e.select(11, 11);
    await e.run('setTextColor', { color: '#1d4ed8' });
    assert.equal((await e.state()).color, '#1d4ed8');
    await e.page.keyboard.type(' in blue', { delay: 15 });
    await e.page.waitForTimeout(40);
    assert.match(await e.html(), /^<p>Hello world<span style="color: rgb\(29, 78, 216\);">( |&nbsp;)in blue<\/span><\/p>$/);
    await e.run('setTextColor', { color: null });
    assert.equal((await e.state()).color, null);
    await e.page.keyboard.type(' plain', { delay: 15 });
    await e.page.waitForTimeout(40);
    assert.match(await e.html(), /in blue<\/span>( |&nbsp;)plain<\/p>$/);
    await e.run('bold');
    await e.run('setHighlight', { color: '#bbf7d0' });
    await e.page.keyboard.type('X', { delay: 15 });
    await e.page.waitForTimeout(40);
    const { bold, highlight, color } = await e.state();
    assert.deepEqual([bold, highlight, color], [true, '#bbf7d0', null]);
    return e;
  },
  async 'undoes text written without the color as the words it is'(b) {
    const e = await open(b, { html: '<p><span style="color: rgb(29, 78, 216);">Blue</span></p>' });
    const start = await e.html();
    await e.cell('Blue', 4);
    await e.run('setTextColor', { color: null });
    await e.page.keyboard.type('plain', { delay: 15 });
    await e.page.waitForTimeout(40);
    assert.equal(await e.html(), '<p><span style="color: rgb(29, 78, 216);">Blue</span>plain</p>');
    await e.run('undo');
    assert.equal(await e.html(), start);
    return e;
  },
  async 'aligns the selected paragraphs, and leaves them to their text again'(b) {
    const e = await open(b, { html: '<p>One</p><p>Two</p><ul><li>Three</li></ul>' });
    await e.cell('Two', 1);
    assert.equal((await e.state()).align, 'left');
    await e.run('align', { align: 'center' });
    assert.equal(await e.html(), '<p>One</p><p style="text-align: center;">Two</p><ul><li>Three</li></ul>');
    assert.equal((await e.state()).align, 'center');
    await e.page.keyboard.press('Enter');
    await e.page.keyboard.type('x');
    assert.equal((await e.state()).align, 'center');
    await e.run('undo');
    await e.run('undo');
    await e.run('align', { align: null });
    assert.equal(await e.html(), '<p>One</p><p>Two</p><ul><li>Three</li></ul>');
    await e.run('undo');
    assert.equal((await e.state()).align, 'center');
    const arabic = await open(b, { html: '<p dir="rtl">مرحبا</p>' });
    await arabic.cell('م', 1);
    assert.equal((await arabic.state()).align, 'right');
    await arabic.close();
    return e;
  },
  async 'has bullets, boxes and the bar of a quote where the text begins'(b) {
    const html = '<p>One</p><ul><li>مرحبا</li></ul><ul><li>Two</li></ul><ul data-type="checklist"><li data-type="checklist-item"><p>صيانة</p></li></ul><blockquote><p>نظيف</p></blockquote>';
    const e = await open(b, { html });
    const shown = () => e.page.evaluate(() => [...document.querySelectorAll('.editora-content :is(ul, blockquote)')].map((node) => getComputedStyle(node).direction).join(' '));
    assert.equal(await shown(), 'rtl ltr rtl rtl');
    // The document says nothing of it.
    assert.ok(!/dir=|direction/.test(await e.html()));
    const box = await e.page.locator('li[data-type="checklist-item"]').boundingBox();
    await e.page.touchscreen.tap(box.x + 10, box.y + 12);
    await e.page.waitForTimeout(60);
    assert.ok(!(await e.html()).includes('data-checked="true"'), 'the left side has no box');
    await e.page.touchscreen.tap(box.x + box.width - 10, box.y + 12);
    await e.page.waitForTimeout(60);
    assert.ok((await e.html()).includes('data-checked="true"'), 'the box is on the right');
    // It goes along while people write.
    await e.cell('Two', 0);
    await e.page.keyboard.insertText('مرحبا ');
    await e.page.waitForTimeout(60);
    assert.equal(await shown(), 'rtl rtl rtl rtl');
    await e.run('undo');
    assert.equal(await shown(), 'rtl ltr rtl rtl');
    await e.cell('م', 1);
    assert.equal((await e.state()).align, 'right');
    const said = await open(b, { html: '<div dir="ltr"><ul><li>مرحبا</li></ul></div><ul dir="rtl"><li>One</li></ul>' });
    assert.equal(await said.page.evaluate(() => [...document.querySelectorAll('.editora-content ul')].map((node) => getComputedStyle(node).direction).join(' ')), 'ltr rtl');
    await said.close();
    const blank = await open(b, { html: '', placeholder: 'اكتب هنا' });
    assert.equal(await blank.page.evaluate(() => getComputedStyle(document.querySelector('.editora-content p')).direction), 'rtl');
    await blank.close();
    return e;
  },
  async 'tracks checklists, colors and alignment, and takes them back'(b) {
    for (const [name, value] of [['checklist'], ['setTextColor', { color: '#b91c1c' }], ['setHighlight', { color: '#fef08a' }], ['align', { align: 'right' }]]) {
      const e = await open(b, TRACKED);
      await e.select(0, 5);
      await e.run(name, value);
      assert.ok((await e.state()).changeCount > 0, name);
      await e.run('rejectAllChanges');
      assert.equal(await e.html(), '<p>Hello world</p>', name);
      await e.close();
    }
    for (const html of ['<ul><li>Milk</li><li>Eggs</li></ul>', '<ol><li>Milk</li></ol>']) {
      const e = await open(b, { html, ...TRACKED });
      await e.cell('Milk', 2);
      await e.run('checklist');
      assert.equal((await e.state()).checklist, true);
      await e.run('rejectAllChanges');
      assert.equal(await e.html(), html);
      await e.close();
    }
    const e = await open(b, { html: tasks(['Milk'], ['Eggs']), ...TRACKED });
    // As when a shared document has arrived.
    for (const editable of [false, true]) await e.send({ type: 'configure', options: { editable } });
    // An iPhone's Return after a word comes without a key press.
    await e.cell('Eggs', 4);
    const taken = await e.page.evaluate(() => !document.querySelector('.editora-content').dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertParagraph', bubbles: true, cancelable: true })));
    assert.equal(taken, true);
    await e.page.keyboard.type('Jam');
    assert.equal(await e.page.evaluate(() => [...document.querySelectorAll('.editora-content li')].map((li) => li.textContent).join()), 'Milk,Eggs,Jam');
    await e.run('rejectAllChanges');
    // A new item, with its box. Two more lines and the list is left; all of it can be taken back.
    await e.cell('Eggs', 4);
    const untouched = await e.html();
    await e.page.keyboard.press('Enter');
    await e.page.keyboard.type('Tea');
    const box = await e.page.evaluate(() => getComputedStyle([...document.querySelectorAll('li')].find((li) => li.textContent.includes('Tea')), '::before').width);
    assert.ok(parseFloat(box) > 15, `the box is ${box} wide`);
    await e.page.keyboard.press('Enter');
    await e.page.keyboard.press('Enter');
    await e.page.keyboard.type('End');
    await e.run('rejectAllChanges');
    assert.equal(await e.html(), untouched);
    // A tick is how far the work is, not a change of the text.
    await e.box('Milk');
    const start = await e.html();
    assert.equal(list(start), '[xMilk][ Eggs]');
    assert.equal((await e.state()).changeCount, 0);
    await e.cell('Eggs', 0);
    await e.page.keyboard.press('Backspace');
    await e.page.waitForTimeout(60);
    assert.ok((await e.state()).changeCount > 0);
    await e.run('rejectAllChanges');
    assert.equal(await e.html(), start);
    return e;
  },
  async 'keeps highlighted text readable on a dark page'(b) {
    const e = await open(b, { theme: 'dark', html: '<p><span style="background-color: rgb(254, 240, 138);">Pale <strong>bold</strong></span> <span style="color: rgb(185, 28, 28); background-color: rgb(254, 240, 138);">own</span></p>' });
    const colors = await e.page.evaluate(() => [...document.querySelectorAll('.editora-content p span, .editora-content p strong')].map((n) => getComputedStyle(n).color));
    assert.deepEqual(colors, ['rgb(24, 24, 27)', 'rgb(24, 24, 27)', 'rgb(185, 28, 28)']);
    return e;
  },
  async 'keeps the document before out of the one that is loaded'(b) {
    for (const extra of [{}, TRACKED]) {
      const e = await open(b, { html: '<p>Private notes</p>', ...extra });
      await e.cell('Private', 13);
      await e.page.keyboard.type(' here');
      await e.run('undo');
      await e.send({ type: 'setHTML', html: '<p>Shared letter</p>', document: 1 });
      await e.run('undo');
      await e.run('redo');
      await e.run('undo');
      assert.equal(await e.html(), '<p>Shared letter</p>');
      // Typing goes on in it, is reported as a change of it, and can be taken back.
      await e.page.keyboard.type('!');
      await e.page.waitForTimeout(500);
      const text = (html) => html.replace(/<[^>]+>/g, '');
      assert.equal(text(await e.html()), 'Shared letter!');
      const last = (await e.messages('change')).at(-1);
      assert.deepEqual([text(last.html), last.document], ['Shared letter!', 1]);
      await e.run('undo');
      await e.run('undo');
      await e.run('undo');
      assert.equal(await e.html(), '<p>Shared letter</p>');
      await e.close();
    }
    return open(b);
  },
  async 'finds the mention being typed, and not an address or a sentence'(b) {
    const e = await open(b, { html: '<p>Hello</p><pre>code</pre>', mentionTriggers: '@#' });
    const typed = async (text) => {
      await e.send({ type: 'setHTML', html: '<p>Hi</p>', document: 1 });
      await e.cell('Hi', 2);
      await e.page.keyboard.type(text);
      const { mention } = await e.state();
      return mention && mention.trigger + mention.query;
    };
    assert.equal(await typed(' @'), '@');
    assert.equal(await typed(' @pri'), '@pri');
    assert.equal(await typed(' @priya sh'), '@priya sh');
    assert.equal(await typed(' (#new'), '#new');
    assert.equal(await typed(' mail a@b.c'), null);
    assert.equal(await typed(' @ 5'), null);
    assert.equal(await typed(' @one two three four'), null);
    await e.page.evaluate(() => document.activeElement.blur());
    assert.equal((await e.state()).mention, null);
    await e.send({ type: 'setHTML', html: '<pre>code </pre>', document: 2 });
    await e.cell('code', 5);
    await e.page.keyboard.type('@a');
    assert.equal((await e.state()).mention, null);
    await e.send({ type: 'configure', options: { mentionTriggers: '' } });
    await e.send({ type: 'setHTML', html: '<p>Hi @</p>', document: 3 });
    await e.cell('Hi', 4);
    assert.equal((await e.state()).mention, null);
    return e;
  },
  async 'puts a mention in the place of what was typed, as the web editor writes it'(b) {
    const e = await open(b, { html: '<p>Hello</p>', mentionTriggers: '@' });
    await e.cell('Hello', 5);
    await e.page.keyboard.type(' @pri');
    await e.run('insertMention', PRIYA);
    assert.equal(await e.html(), `<p>Hello ${mention()}&nbsp;</p>`);
    assert.equal((await e.state()).mention, null);
    await e.page.keyboard.type('and you');
    assert.equal(text(await e.html()), 'Hello @Priya Sharma and you');
    await e.run('undo');
    await e.run('undo');
    if (/span/.test(await e.html())) await e.run('undo');
    assert.equal(text(await e.html()), 'Hello @pri');
    await e.run('redo');
    assert.match(await e.html(), /data-mention-id="u1"/);
    // A text of its own, and a space that is there already is not doubled.
    await e.send({ type: 'setHTML', html: '<p>Ask  now</p>', document: 1 });
    await e.cell('Ask', 4);
    await e.run('insertMention', { ...PRIYA, value: 'Priya' });
    assert.equal(text(await e.html()).replace(/\s+/g, ' '), 'Ask Priya now');
    return e;
  },
  async 'takes out the whole of a mention with one key'(b) {
    const e = await open(b, { html: `<p>Ask ${mention()} today</p><p>${mention()}</p>`, mentionTriggers: '@' });
    await e.cell(' today', 0);
    assert.equal((await e.state()).mention, null);
    await e.page.keyboard.press('Backspace');
    assert.equal(text(await e.html()).replace(/\s+/g, ' '), 'Ask today@Priya Sharma');
    await e.page.keyboard.type('Bo');
    assert.equal(text(await e.html()).replace(/\s+/g, ' '), 'Ask Bo today@Priya Sharma');
    for (let i = 0; i < 4; i += 1) await e.run('undo');
    assert.equal(await e.html(), `<p>Ask ${mention()} today</p><p>${mention()}</p>`);
    await e.cell('Ask', 4);
    await e.page.keyboard.press('Delete');
    assert.equal(text(await e.html()).replace(/\s+/g, ' '), 'Ask today@Priya Sharma');
    // Alone in its line.
    await e.page.evaluate(() => document.getSelection().collapse(document.querySelector('.editora-content p:last-child'), 1));
    await e.page.keyboard.press('Backspace');
    await e.page.keyboard.type('Bo');
    assert.match(await e.html(), /<p>Bo(<br>)?<\/p>$/);
    return e;
  },
  async 'does not take a name for bold text, and types on where one was deleted'(b) {
    const e = await open(b, { html: `<p>Ask ${mention()}</p><p><strong>Ask ${mention()}</strong></p>`, mentionTriggers: '@' });
    const beside = (index) =>
      e.page.evaluate((index) => {
        const name = document.querySelectorAll('.rte-mention')[index];
        document.querySelector('.editora-content').focus();
        getSelection().collapse(name.parentNode, [...name.parentNode.childNodes].indexOf(name) + 1);
      }, index);
    await beside(1);
    await e.page.waitForTimeout(40);
    assert.equal((await e.state()).bold, true);
    await beside(0);
    await e.page.waitForTimeout(40);
    assert.equal((await e.state()).bold, false);
    await e.page.keyboard.press('Backspace');
    await e.page.waitForTimeout(40);
    await e.page.keyboard.type('him');
    assert.equal(text((await e.html()).split('</p>')[0]).replace(/\u00A0/g, ' '), 'Ask him');
    await e.run('undo');
    await e.run('undo');
    assert.ok((await e.html()).startsWith(`<p>Ask ${mention()}</p>`));
    return e;
  },
  async 'goes on beside a mention that Undo brought back'(b) {
    const inside = (e) => e.page.evaluate(() => Boolean(getSelection().anchorNode.parentElement.closest('.rte-mention')) && getSelection().anchorOffset);
    for (const extra of [{}, TRACKED]) {
      const e = await open(b, { html: '<p>Hello</p>', mentionTriggers: '@', ...extra });
      await e.cell('Hello', 5);
      await e.page.keyboard.type(' @pri');
      await e.run('insertMention', PRIYA);
      await e.page.keyboard.press('Backspace');
      await e.page.waitForTimeout(1100);
      await e.page.keyboard.press('Backspace');
      await e.page.waitForTimeout(1100);
      await e.page.keyboard.type('so');
      await e.run('undo');
      await e.run('undo');
      await e.page.waitForTimeout(40);
      const plain = async () => text(await e.html()).replace(/\u00A0/g, ' ').trimEnd();
      assert.equal(await plain(), 'Hello @Priya Sharma');
      assert.ok(!(await inside(e)), 'the caret is in the name');
      await e.page.keyboard.type('!');
      assert.equal(await plain(), 'Hello @Priya Sharma!');
      await e.page.keyboard.press('Backspace');
      await e.page.keyboard.press('Backspace');
      if (extra.trackChanges) await e.run('acceptAllChanges');
      assert.equal(await plain(), 'Hello');
      await e.close();
    }
    return open(b);
  },
  async 'makes a mention one suggestion with the words around it, and strikes one out whole'(b) {
    const e = await open(b, { html: '<p>Hello team</p>', mentionTriggers: '@', ...TRACKED });
    await e.cell('Hello', 5);
    await e.page.keyboard.type(' @pri');
    await e.run('insertMention', PRIYA);
    await e.page.keyboard.type('and');
    assert.equal((await e.state()).changeCount, 1);
    assert.equal(text(await e.html()), 'Hello @Priya Sharma and team');
    await e.run('rejectAllChanges');
    assert.equal(await e.html(), '<p>Hello team</p>');
    await e.send({ type: 'setHTML', html: `<p>Ask ${mention()} today</p>`, document: 1 });
    await e.cell(' today', 0);
    await e.page.keyboard.press('Backspace');
    assert.match(await e.html(), /data-track-change="delete"[^>]*><span class="rte-mention"[^>]*>@Priya Sharma<\/span><\/span> today/);
    // The next one goes on to what is before it.
    await e.page.keyboard.press('Backspace');
    await e.page.keyboard.type('Bo');
    await e.run('rejectAllChanges');
    assert.equal(await e.html(), `<p>Ask ${mention()} today</p>`);
    await e.cell(' today', 0);
    await e.page.keyboard.press('Backspace');
    await e.run('acceptAllChanges');
    assert.equal(await e.html(), '<p>Ask  today</p>');
    return e;
  },
  async 'keeps mentions and checklists that are cut and pasted'(b) {
    const list = '<ul data-type="checklist"><li data-type="checklist-item" data-checked="true"><p>done</p></li><li data-type="checklist-item" data-checked="false"><p>todo</p><ul><li>under</li></ul></li></ul>';
    for (const extra of [{}, TRACKED]) {
      const e = await open(b, { html: '<p>Hello </p>', mentionTriggers: '@', ...extra });
      await e.cell('Hello', 6);
      // The browser puts the looks of what is copied on it.
      await e.paste(`<meta charset="utf-8"><span style="color:#000">Ask </span><span class="rte-mention" data-mention="true" data-mention-id="u1" style="color: rgb(29, 78, 216);">@Priya Sharma</span><span> soon</span>`, 'Ask @Priya Sharma soon');
      await e.page.keyboard.type('!');
      assert.ok((await e.html()).includes(mention()));
      assert.equal(text(await e.html()), 'Hello Ask @Priya Sharma soon!');
      if (extra.trackChanges) {
        // Taking back the letter typed after one leaves it.
        for (let i = 0; i < 6; i += 1) await e.page.keyboard.press('Backspace');
        assert.ok((await e.html()).includes(mention()));
        await e.run('rejectAllChanges');
        assert.equal(await e.html(), '<p>Hello </p>');
      }
      await e.send({ type: 'setHTML', html: '<p>a</p><p>b</p>', document: 1 });
      await e.cell('a', 1);
      await e.paste(list, 'done todo under');
      if (extra.trackChanges) await e.run('acceptAllChanges');
      assert.equal((await e.html()).replace(/ class="[^"]*"/g, ''), `<p>a</p>${list}<p>b</p>`);
      await e.close();
    }
    return open(b);
  },
  async 'begins a mention with the button, anywhere'(b) {
    for (const extra of [{}, TRACKED]) {
      const e = await open(b, { html: '', mentionTriggers: '@', ...extra });
      await e.send({ type: 'focus' });
      await e.run('startMention');
      assert.deepEqual((await e.state()).mention, { trigger: '@', query: '' });
      // Pressed again, there is one already.
      await e.run('startMention');
      assert.equal(text(await e.html()), '@');
      await e.run('insertMention', PRIYA);
      await e.page.keyboard.press('Enter');
      await e.page.keyboard.type('Next');
      if (extra.trackChanges) await e.run('acceptAllChanges');
      assert.equal(await e.html(), `<p>${mention()}&nbsp;</p><p>Next</p>`);
      // After a word it needs a space.
      await e.run('startMention');
      assert.match(text(await e.html()), /Next @$/);
      await e.close();
    }
    return open(b);
  },
  async 'says which mention was tapped while it is read-only, and puts the caret after it while it is not'(b) {
    const e = await open(b, { html: `<p>Ask ${mention()} today</p>`, editable: false, mentionTriggers: '@' });
    const tap = async () => {
      const { x, y } = await e.page.locator('.rte-mention').boundingBox();
      await e.page.touchscreen.tap(x + 20, y + 8);
      await e.page.waitForTimeout(80);
    };
    await tap();
    assert.deepEqual(await e.messages('mention'), [{ type: 'mention', id: 'u1', text: '@Priya Sharma' }]);
    await e.send({ type: 'configure', options: { editable: true } });
    await e.cell('Ask', 0);
    await tap();
    await e.page.keyboard.type('!');
    assert.equal(text(await e.html()), 'Ask @Priya Sharma! today');
    assert.equal((await e.messages('mention')).length, 1);
    return e;
  },
};

/** What a phone keyboard does, through Chromium's own IME entry points: it composes every word. */
async function keyboard(e) {
  const client = await e.page.context().newCDPSession(e.page);
  const compose = async (text, replacementStart, replacementEnd) => {
    await client.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length, replacementStart, replacementEnd });
    await e.page.waitForTimeout(20);
  };
  const commit = async (text) => {
    await client.send('Input.insertText', { text });
    await e.page.waitForTimeout(40);
  };
  return { compose, commit };
}
const TRACKING = { trackChanges: { author: 'Me', enabled: true } };
const bare = (html) => html.replace(/ (data-track-(time|author|change|group|before)|class|contenteditable)="[^"]*"/g, '');

const chromiumChecks = {
  async 'takes a mention in the middle of a word from a phone keyboard, and types on after it'(b) {
    for (const extra of [{}, TRACKING]) {
      const e = await open(b, { html: '<p>Hello</p>', mentionTriggers: '@', ...extra });
      const { compose, commit } = await keyboard(e);
      await e.cell('Hello', 5);
      await commit(' @');
      await compose('p');
      await compose('pri');
      assert.deepEqual((await e.state()).mention, { trigger: '@', query: 'pri' });
      await e.run('insertMention', PRIYA);
      await e.page.waitForTimeout(80);
      assert.equal(text(await e.html()).trimEnd(), 'Hello @Priya Sharma');
      await compose('ok');
      await commit('ok');
      await e.page.waitForTimeout(60);
      assert.equal(text(await e.html()), 'Hello @Priya Sharma ok');
      if (extra.trackChanges) {
        assert.equal((await e.state()).changeCount, 1);
        await e.run('rejectAllChanges');
        assert.equal(await e.html(), '<p>Hello</p>');
      }
      await e.close();
    }
    return open(b);
  },
  async 'keeps a mention whole while a phone keyboard types and deletes right beside it'(b) {
    const M = mention('u1', '@Priya');
    for (const extra of [{}, TRACKING]) {
      const e = await open(b, { html: `<p>Ask ${M}</p>`, mentionTriggers: '@', ...extra });
      const { compose, commit } = await keyboard(e);
      const caret = (end) =>
        e.page.evaluate((end) => {
          const content = document.querySelector('.editora-content');
          const name = content.querySelector('.rte-mention').firstChild;
          content.focus();
          getSelection().collapse(name, end ? name.length : 0);
        }, end);
      const plain = async () => text(await e.html()).replace(/\u00A0/g, ' ');
      const name = async () => (await e.html()).match(/rte-mention[^>]*>(.*?)<\/span>/)?.[1];
      await caret(true);
      await compose('o');
      await compose('ok');
      await commit('ok');
      await e.page.waitForTimeout(60);
      assert.deepEqual([await name(), await plain()], ['@Priya', 'Ask @Priyaok']);
      // Goes on after it.
      await commit('!');
      await e.page.waitForTimeout(60);
      assert.deepEqual([await name(), await plain()], ['@Priya', 'Ask @Priyaok!']);
      await caret(false);
      await compose('so');
      await commit('so ');
      await e.page.waitForTimeout(60);
      assert.deepEqual([await name(), await plain()], ['@Priya', 'Ask so @Priyaok!']);
      // Never was the app given a name with other letters in it.
      for (const { html } of await e.messages('change')) if (html.includes('rte-mention')) assert.match(html, /rte-mention[^>]*>@Priya</);

      // The keyboard takes the name for a word, and shortens that.
      await e.send({ type: 'setHTML', html: `<p>Ask ${M}</p>`, document: 1 });
      await caret(true);
      await compose('@Priy', 4, 10);
      await e.page.waitForTimeout(150);
      if (extra.trackChanges) {
        assert.match(await e.html(), /data-track-change="delete"[^>]*><span class="rte-mention"[^>]*>@Priya<\/span><\/span>/);
        await e.run('rejectAllChanges');
        assert.equal(await e.html(), `<p>Ask ${M}</p>`);
      } else assert.equal((await plain()).trimEnd(), 'Ask');

      // Enter there begins a paragraph.
      await e.send({ type: 'setHTML', html: `<p>Ask ${M}</p>`, document: 2 });
      await caret(true);
      await e.page.keyboard.press('Enter');
      await commit('Next');
      await e.page.waitForTimeout(60);
      if (extra.trackChanges) await e.run('acceptAllChanges');
      assert.equal(await e.html(), `<p>Ask ${M}</p><p>Next</p>`);
      await e.close();
    }
    return open(b);
  },
  async 'keeps the space at the end of a line when what came after it is deleted'(b) {
    const plain = (html) => text(html).replace(/\u00A0/g, ' ');
    for (const extra of [TRACKING, {}]) {
      const e = await open(b, { html: '<p>Hello</p>', mentionTriggers: '@', ...extra });
      const { compose, commit } = await keyboard(e);
      await e.cell('Hello', 5);
      await commit(' ');
      await commit('@');
      await e.run('insertMention', PRIYA);
      await e.page.keyboard.press('Backspace');
      await e.page.keyboard.press('Backspace');
      await compose('ok');
      await commit('ok');
      await e.page.waitForTimeout(60);
      assert.equal(plain(await e.html()), 'Hello ok');
      await commit(' ');
      await commit('b');
      await e.page.keyboard.press('Backspace');
      await compose('so');
      await commit('so');
      await e.page.waitForTimeout(60);
      assert.equal(plain(await e.html()), 'Hello ok so');
      // One that was there before.
      await e.send({ type: 'setHTML', html: `<p>Ask ${mention()}</p>`, document: 1 });
      await e.page.evaluate(() => getSelection().collapse(document.querySelector('.editora-content p'), 2));
      await e.page.keyboard.press('Backspace');
      if (extra.trackChanges) await e.run('acceptAllChanges');
      await compose('him');
      await commit('him');
      await e.page.waitForTimeout(60);
      assert.equal(plain(await e.html()), 'Ask him');
      await e.close();
    }
    return open(b);
  },
  async 'does not bring a document back when the keyboard never said that a word was over'(b) {
    const e = await open(b, { html: '<p>Private notes</p>', ...TRACKING });
    const { compose, commit } = await keyboard(e);
    const say = (type) => e.page.evaluate((type) => document.querySelector('.editora-content').dispatchEvent(new CompositionEvent(type, { bubbles: true })), type);
    await e.cell('Private', 13);
    await say('compositionstart');
    await e.send({ type: 'setHTML', html: '<p>Shared letter</p>', document: 1 });
    await e.page.waitForTimeout(80);
    assert.equal(await e.html(), '<p>Shared letter</p>');
    await e.cell('Shared', 13);
    await compose('s');
    await commit('s');
    await e.page.waitForTimeout(80);
    await e.run('rejectAllChanges');
    assert.equal(await e.html(), '<p>Shared letter</p>');
    return e;
  },
  async 'finishes a word, and not in the document loaded meanwhile'(b) {
    const e = await open(b, { html: '<p>Private notes</p>', ...TRACKING });
    const { compose } = await keyboard(e);
    await e.cell('Private', 13);
    await compose('x');
    // The word ends, and the app loads another document before track changes has looked at it.
    await e.page.evaluate(() => {
      document.querySelector('.editora-content').addEventListener('compositionend', () => {
        window.__editora.receive({ type: 'setHTML', html: '<p>Shared letter</p>', document: 1 });
      }, { once: true });
      document.activeElement.blur();
    });
    await e.page.waitForTimeout(150);
    assert.equal(await e.html(), '<p>Shared letter</p>');
    await e.run('undo');
    assert.equal(await e.html(), '<p>Shared letter</p>');
    return e;
  },
  async 'takes back a word from a phone keyboard with one Undo'(b) {
    const e = await open(b, { html: '<p>Shop</p>', ...TRACKING });
    const { compose, commit } = await keyboard(e);
    await e.cell('Shop', 4);
    await commit(' ');
    for (const part of ['m', 'mi', 'mil', 'milk']) {
      await compose(part);
      // Slower than what is taken for one run of typing.
      await e.page.waitForTimeout(1050);
    }
    await commit('milk');
    const plain = async () => (await e.html()).replace(/&nbsp;/g, ' ').replace(/<\/?span[^>]*>/g, '');
    assert.equal(await plain(), '<p>Shop milk</p>');
    await e.run('undo');
    assert.equal((await plain()).replace(' <', '<'), '<p>Shop</p>');
    await e.run('undo');
    await e.run('undo');
    assert.equal(await e.html(), '<p>Shop</p>');
    return e;
  },
  async 'tracks words a phone keyboard composes, as one insertion'(b) {
    const e = await open(b, TRACKING);
    await e.select(11, 11);
    const { compose, commit } = await keyboard(e);
    for (const word of ['one', 'two']) {
      await commit(' ');
      for (let i = 1; i <= word.length; i += 1) await compose(word.slice(0, i));
      await commit(word);
    }
    assert.equal(bare(await e.html()), '<p>Hello world<span> one two</span></p>');
    return e;
  },
  async 'goes on in the new paragraph after Enter in a word'(b) {
    for (const config of [{}, TRACKING]) {
      const e = await open(b, config);
      await e.select(11, 11);
      const { compose, commit } = await keyboard(e);
      await compose('cat');
      await commit('cat\n');
      await compose('n');
      await commit('next');
      const html = bare(await e.html()).replace(/<\/?span>|<br>/g, '');
      assert.equal(html, '<p>Hello worldcat</p><p>next</p>');
      if (config === TRACKING) {
        await e.run('rejectAllChanges');
        assert.equal(await e.html(), '<p>Hello world</p>');
        return e;
      }
      await e.close();
    }
  },
  async 'marks every new paragraph when words and Enter come together'(b) {
    for (const [html, before, after] of [['<p>Hello world</p>', 'p', 'p'], ['<ul><li>Hello world</li></ul>', 'li', 'li'], ['<h2>Hello world</h2>', 'h2', 'p']]) {
      const e = await open(b, { ...TRACKING, html });
      await e.select(11, 11, `.editora-content ${before}`);
      const { compose, commit } = await keyboard(e);
      for (const word of ['!', 'one', 'two', 'three']) {
        await compose(word);
        await commit(`${word}\n`);
      }
      await compose('end');
      await commit('end');
      const lines = await e.page.evaluate((s) => [...document.querySelectorAll(`.editora-content ${s}`)].slice(-4).map((line) =>
        [...line.childNodes].map((node) => (node.matches?.('.rte-track-para') ? '¶' : node.localName === 'br' ? '|' : node.innerHTML)).join('')), after);
      assert.deepEqual(lines, ['¶one', '¶two', '¶three', '¶end']);
      await e.run('rejectAllChanges');
      assert.equal(await e.html(), html);
      if (before === 'h2') return e;
      assert.deepEqual(e.errors, []);
      await e.close();
    }
  },
  async 'starts a line with a space after a word and Enter together'(b) {
    const e = await open(b, TRACKING);
    await e.select(11, 11);
    const { compose, commit } = await keyboard(e);
    await commit(' ');
    await compose('one');
    await commit('one\n');
    assert.equal((await e.state()).changeCount, 2);
    await commit(' ');
    await compose('two');
    await commit('two');
    assert.equal(bare(await e.html()), '<p>Hello world<span> one</span></p><p><span></span><span> two</span></p>');
    return e;
  },
  async 'goes on in the next item of a checklist after Return in a word'(b) {
    for (const config of [{}, TRACKING]) {
      const e = await open(b, { ...config, html: tasks(['Eggs', true], ['Bread']) });
      const { compose, commit } = await keyboard(e);
      await e.cell('Eggs', 4);
      await compose('Eggs', 0, 4);
      await commit('Eggs\n');
      await compose('milk');
      await commit('milk');
      await commit('\n');
      await compose('tea');
      await commit('tea');
      assert.equal(list(bare(await e.html()).replace(/<\/?span>/g, '')), '[xEggs][ milk][ tea][ Bread]', config === TRACKING ? 'tracked' : 'plain');
      await e.close();
    }
    const e = await open(b, { html: '<p>Eggs</p><p>Bread</p>' });
    const { commit } = await keyboard(e);
    await e.cell('Eggs', 2);
    await commit('\n');
    await commit('big ');
    assert.equal((await e.html()).replace(/&nbsp;/g, ' '), '<p>Eg</p><p>big gs</p><p>Bread</p>');
    await e.close();
    return open(b);
  },
  async 'deletes at the start of a line although the WebView deletes there too, whatever it is told'(b) {
    const milk = tasks(['Milk'], ['Tea']);
    for (const [html, to, from, result, extra] of [
      [tasks(['Eggs', true], ['Milk'], ['Tea']), 'Milk', 'Eggs', '[xEggs]<p>!Milk</p>[ Tea]'],
      [`<p>Shop</p>${milk}`, 'Milk', 'Shop', '<p>Shop</p><p>!Milk</p>[ Tea]'],
      [`<p>Shop</p>${milk}`, 'Milk', 'Shop', '<p>Shop</p><p>!Milk</p>[ Tea]', TRACKED],
      ['<p>One</p><p>Two</p>', 'Two', 'One', '<p>One!Two</p>'],
      ['<p>One</p><p>Two</p>', 'Two', 'One', '<p>One!</p><p>Two</p>', TRACKED],
    ]) {
      const e = await open(b, { html, ...extra });
      await e.cell(to, 0);
      await e.page.evaluate(([before, after]) => {
        // Google's keyboard selects back over the boundary. The WebView knows both ends before it asks, deletes what is
        // still there, reports it, and leaves the caret at the first of them.
        const content = document.querySelector('.editora-content');
        const texts = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
        const nodes = {};
        for (let node = texts.nextNode(); node; node = texts.nextNode()) nodes[node.data] ??= node;
        const [start, end] = [nodes[before], nodes[after]];
        const selection = getSelection();
        selection.setBaseAndExtent(start, before.length, end, 0);
        content.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }));
        if (start.isConnected || end.isConnected) {
          selection.setBaseAndExtent(start.isConnected ? start : end, 0, end.isConnected ? end : start, 0);
          document.execCommand('delete');
        }
        const first = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
        while (first.nextNode() && first.currentNode.data !== before);
        selection.collapse(first.currentNode, before.length);
      }, [from, to]);
      await e.page.waitForTimeout(120);
      await e.page.keyboard.type('!');
      await e.page.waitForTimeout(60);
      assert.equal(list((await e.html()).replace(/ (class|data-track-[a-z]+)="[^"]*"/g, '').replace(/<\/?span[^>]*>/g, '')), result);
      if (!extra) {
        for (let step = 0; step < 4 && (await e.html()) !== html; step += 1) await e.run('undo');
        assert.equal(await e.html(), html);
      }
      await e.close();
    }
    return open(b);
  },
  async 'has the keyboard read the document that was loaded'(b) {
    const e = await open(b, { html: '<p>Before</p>' });
    await e.cell('Before', 6);
    await e.page.evaluate(() => {
      window.read = [];
      const content = document.querySelector('.editora-content');
      content.addEventListener('focus', () => window.read.push(content.textContent));
    });
    await e.send({ type: 'setHTML', html: '<p>After</p>', document: 2 });
    await e.page.waitForTimeout(60);
    // Google's keyboard reads the text when the focus comes, and keeps the word it finds there.
    assert.equal(await e.page.evaluate(() => window.read.at(-1)), 'After');
    assert.ok(await e.page.evaluate(() => document.activeElement === document.querySelector('.editora-content')));
    return e;
  },
  async 'keeps what is struck out although the WebView deletes it'(b) {
    const del = (words) => `<del>${words}</del>`;
    for (const [html, from, to, result] of [
      ['<p>Hi <strong>you</strong>. Yes</p>', ['. Yes', 0], ['. Yes', 1], `<p>Hi <strong>you</strong>!${del('.')} Yes</p>`],
      ['<p>Hi <strong>you</strong> all</p>', ['you', 0], ['you', 3], `<p>Hi <strong>!${del('you')}</strong> all</p>`],
      ['<p>Hi <strong>you</strong> all</p>', ['Hi ', 1], ['you', 2], `<p>H!${del('i ')}<strong>${del('yo')}u</strong> all</p>`],
      ['<p>One</p><p>Two</p>', ['One', 1], ['Two', 2], `<p>O!${del('ne')}</p><p>${del('Tw')}o</p>`],
      ['<ul><li>One</li><li>Two</li></ul><p>End</p>', ['One', 0], ['Two', 3], `<ul><li>!${del('One')}</li><li>${del('Two')}</li></ul><p>End</p>`],
    ]) {
      const e = await open(b, { html, ...TRACKED });
      await e.cell(from[0], from[1]);
      await e.page.evaluate(([[before, start], [after, end]]) => {
        const content = document.querySelector('.editora-content');
        const texts = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
        const nodes = {};
        for (let node = texts.nextNode(); node; node = texts.nextNode()) nodes[node.data] ??= node;
        const [first, last] = [nodes[before], nodes[after]];
        getSelection().setBaseAndExtent(first, start, last, end);
        // The WebView knows both ends before it asks, and deletes between them what is still in the document.
        window.addEventListener(
          'beforeinput',
          () => {
            if (!first.isConnected && !last.isConnected) return;
            getSelection().setBaseAndExtent(first.isConnected ? first : last, 0, last.isConnected ? last : first, (last.isConnected ? last : first).data.length);
            document.execCommand('delete');
          },
          { once: true },
        );
      }, [from, to]);
      await e.page.keyboard.press('Backspace');
      await e.page.waitForTimeout(80);
      const plain = async () => (await e.html()).replace(/<span[^>]*delete[^>]*>(.*?)<\/span>/g, '<del>$1</del>').replace(/<span[^>]*insert[^>]*>(.*?)<\/span>/g, '$1').replace(/<span[^>]*><\/span>/g, '').replace(/ data-[a-z-]+="[^"]*"/g, '');
      assert.equal(await plain(), result.replace('!', ''));
      // Its keyboard takes the text for gone, and is right about all there is before the caret.
      const before = await e.page.evaluate(() => {
        const range = getSelection().getRangeAt(0).cloneRange();
        range.setStart(document.querySelector('.editora-content'), 0);
        return range.toString();
      });
      assert.equal(before, result.split('!')[0].replace(/<[^>]*>/g, ''));
      // It selects what is struck out for the next key: that goes on in front of it.
      await e.page.evaluate(() => {
        const struck = document.querySelector('[data-track-change="delete"]').firstChild;
        getSelection().setBaseAndExtent(struck, 0, struck, 1);
      });
      const was = await plain();
      if (before.trim()) {
        await e.page.keyboard.press('Backspace');
        assert.notEqual(await plain(), was);
      }
      await e.run('rejectAllChanges');
      assert.equal(await e.html(), html);
      await e.close();
    }
    return open(b);
  },
  async 'formats what is typed after a tap on a button, whatever the keyboard does'(b) {
    const tags = { bold: 'b', italic: 'i', underline: 'u', strikethrough: 's, strike' };
    const interruptions = {
      none: async () => {},
      'picks up the word before': async (e, { compose, commit }) => {
        await compose('world', 6, 11);
        await commit('world');
      },
      'closes and comes back': async (e) => {
        await e.page.evaluate(() => document.activeElement.blur());
        await e.select(11, 11);
      },
    };
    for (const config of [{}, TRACKING]) {
      for (const [name, tag] of Object.entries(tags)) {
        for (const [what, interrupt] of Object.entries(interruptions)) {
          const e = await open(b, config);
          const keys = await keyboard(e);
          const type = async (word) => {
            for (let i = 1; i <= word.length; i += 1) await keys.compose(word.slice(0, i));
            await keys.commit(word);
          };
          const about = `${name}, ${config === TRACKING ? 'tracked, ' : ''}keyboard: ${what}`;
          await e.select(11, 11);
          await e.run(name);
          await interrupt(e, keys);
          assert.equal((await e.state())[name], true, `${about}: lit before typing`);
          await type('one');
          await keys.commit(' ');
          await type('two');
          assert.equal((await e.state())[name], true, `${about}: lit after typing`);
          await e.run(name);
          await type('off');
          assert.equal((await e.state())[name], false, `${about}: turned off`);
          const parts = await e.page.evaluate((t) => {
            const content = document.querySelector('.editora-content');
            return [[...content.querySelectorAll(t)].map((node) => node.textContent).join(''), content.textContent];
          }, tag);
          assert.deepEqual(parts.map((text) => text.replace(/\u00a0/g, ' ')), ['one two', 'Hello worldone twooff'], about);
          assert.deepEqual(e.errors, []);
          await e.close();
        }
      }
    }
    const e = await open(b, TRACKING);
    await e.select(11, 11);
    await (await keyboard(e)).commit('new');
    await e.select(0, 3, '.rte-track-insert');
    await e.run('underline');
    assert.equal(bare(await e.html()), '<p>Hello world<span><u>new</u></span></p>');
    assert.equal((await e.state()).underline, true);
    await e.run('underline');
    assert.equal(bare(await e.html()), '<p>Hello world<span>new</span></p>');
    // A caret put somewhere else starts afresh.
    await e.select(11, 11);
    await e.run('bold');
    await e.select(2, 2);
    assert.equal((await e.state()).bold, false);
    return e;
  },
  async 'does not touch a word the keyboard only picked up'(b) {
    const e = await open(b, TRACKING);
    await e.select(11, 11);
    const { compose, commit } = await keyboard(e);
    await compose('world', 6, 11);
    await commit('world');
    assert.equal(await e.html(), '<p>Hello world</p>');
    return e;
  },
  async 'finishes the word being composed before a command or a save'(b) {
    const e = await open(b, TRACKING);
    await e.select(11, 11);
    const { compose } = await keyboard(e);
    await compose('wor', 6, 11);
    await e.send({ type: 'getHTML', id: 900 });
    await e.page.waitForTimeout(80);
    const saved = (await e.messages('html')).find((m) => m.id === 900).html;
    assert.equal(bare(saved), '<p>Hello wor<span>ld</span></p>');
    await compose('x');
    await e.run('rejectAllChanges');
    await e.page.waitForTimeout(60);
    assert.equal(await e.html(), '<p>Hello world</p>');
    return e;
  },
};

let failed = 0;
/** Part of the name of the checks to run. */
const only = process.argv[3];

async function runCheck(name, browser, title, check) {
  try {
    const editor = await check(browser);
    assert.deepEqual(editor.errors, []);
    await editor.close();
    console.log(`ok   ${name}: ${title}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}: ${title}\n     ${error.message.split('\n').slice(0, 12).join('\n     ')}`);
  }
}

await Promise.all(
  ['chromium', 'webkit'].map(async (name) => {
    const browser = await playwright[name].launch();
    const waiting = Object.entries(name === 'chromium' ? { ...checks, ...chromiumChecks } : checks).filter(([title]) => !only || title.includes(only));
    // Each check has a context of its own, so a few can run at once.
    const lane = async () => {
      for (let next = waiting.shift(); next; next = waiting.shift()) await runCheck(name, browser, ...next);
    };
    await Promise.all([lane(), lane()]);
    await browser.close();
  }),
);
process.exit(failed ? 1 : 0);
