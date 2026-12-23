#!/usr/bin/env node
// Takes the README pictures that show a feature with sample data (sandbox/readme/scenes): comments, the media
// manager, the markdown editor, review tools, the default look of ui-core, the workflow builder and the moving
// demo at the top of the main README. The pictures of quoted examples come from screenshots.mjs.
//
//   npm --prefix sandbox run dev -- --port 5190          # in another terminal, after a build
//   node scripts/readme-examples/scenes.mjs [part of a file name ...]
//
// The demo is a GIF: this writes its frames, and gif.py (Python with Pillow) puts them together.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadPlaywright, root, sandboxUrl } from './shared.mjs';

const only = process.argv.slice(2);
const { chromium } = await loadPlaywright();
const wait = (page, ms = 500) => page.waitForTimeout(ms);
/** Press a toolbar button, from the overflow row when that is where it is. */
const command = async (page, name) => {
  const shown = page.locator(`[data-command="${name}"]`).filter({ visible: true }).last();
  if (!(await shown.isVisible())) await page.locator('.rte-toolbar-more-button').click();
  await shown.click();
};
const button = (page, name) => page.getByRole('button', { name, exact: true }).first();

/** Select `text` in the editor, as a drag would. */
const selectText = (page, text) =>
  page.evaluate((wanted) => {
    const content = document.querySelector('.rte-content');
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.data.indexOf(wanted);
      if (at < 0) continue;
      content.focus();
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + wanted.length);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      return;
    }
    throw new Error(`"${wanted}" is not in the document`);
  }, text);

const openMedia = async (page) => {
  await page.locator('.rte-content p').first().click();
  await command(page, 'insertImage');
  await page.getByRole('option', { name: 'hero-launch.jpg' }).or(page.getByLabel('hero-launch.jpg')).first().waitFor();
  await wait(page, 700);
};
const tile = (page, name) => page.getByLabel(name, { exact: true }).first();
const dropFile = (page) =>
  page.evaluate(() => {
    const data = new DataTransfer();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 300;
    const context = canvas.getContext('2d');
    context.fillStyle = '#d94c72';
    context.fillRect(0, 0, 300, 300);
    const bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), (c) => c.charCodeAt(0));
    data.items.add(new File([bytes], 'poster.png', { type: 'image/png' }));
    const target = document.querySelector('[role="dialog"], dialog[open]');
    for (const type of ['dragenter', 'dragover', 'drop']) target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
  });

const comments = 'packages/plugins/comments/docs/images/comments-';
const media = 'packages/plugins/media-manager/docs/images/media-';
const markdown = 'packages/markdown-editor/docs/images/';
const openComments = async (page) => { await command(page, 'toggleComments'); await wait(page, 600); };

const shots = [
  { out: `${comments}panel.png`, scene: 'comments', size: [1000, 640], async act(page) { await openComments(page); await page.locator('#a1').click(); } },
  { out: `${comments}selection.png`, scene: 'comments', size: [1000, 640], async act(page) { await selectText(page, 'then share the final figures with the board before the end of the month.'); } },
  {
    out: `${comments}new.png`, scene: 'comments', size: [1000, 640],
    async act(page) {
      await selectText(page, 'then share the final figures with the board before the end of the month.');
      await wait(page, 500);
      await button(page, 'Comment').click();
      await wait(page, 500);
      await page.keyboard.type('Should this be 4.2 points? I get a different number from the spreadsheet.');
    },
  },
  { out: `${comments}mobile-dark.png`, scene: 'comments', query: 'theme=dark&height=700', size: [390, 800], phone: true, act: openComments },

  { out: `${media}library.png`, scene: 'media', size: [1120, 740], async act(page) { await openMedia(page); await button(page, 'All').click(); await wait(page); await tile(page, 'hero-launch.jpg').click(); await dropFile(page); } },
  {
    out: `${media}list.png`, scene: 'media', size: [1120, 740],
    async act(page) { await openMedia(page); await button(page, 'All').click(); await button(page, 'List view').click(); await wait(page); await tile(page, 'harbor-sunrise.jpg').click(); await tile(page, 'lavender-field.jpg').click({ modifiers: ['ControlOrMeta'] }); },
  },
  {
    out: `${media}image-editor.png`, scene: 'media', size: [1120, 740],
    async act(page) { await openMedia(page); await tile(page, 'hero-launch.jpg').click(); await button(page, 'Edit hero-launch.jpg').click(); await wait(page, 700); await button(page, '16:9').click(); },
  },
  { out: `${media}phone-dark.png`, scene: 'media', query: 'theme=dark', size: [390, 800], phone: true, async act(page) { await openMedia(page); await page.getByText('Images', { exact: true }).first().click(); await wait(page); await tile(page, 'hero-launch.jpg').click(); } },
  { out: `${media}in-editor.png`, scene: 'media', query: 'figure=1', size: [960, 640], async act(page) { await page.locator('.rte-content img').click(); await wait(page); await page.locator('.media-floating-toolbar button[title*="enter"], .media-floating-toolbar button[aria-label*="enter"]').first().click(); } },

  { out: `${markdown}editor-light.png`, scene: 'markdown', size: [1040, 700], element: '.scene' },
  { out: `${markdown}editor-dark.png`, scene: 'markdown', query: 'theme=dark', size: [1040, 700], element: '.scene' },
  { out: `${markdown}rich-text.png`, scene: 'markdown', query: 'variant=rich', size: [1040, 700], element: '.scene' },
  { out: `${markdown}preview.png`, scene: 'markdown', query: 'variant=preview', size: [760, 900], element: '.scene', async act(page) { await page.locator('.md-preview summary, summary').first().click(); } },
  { out: `${markdown}translated.png`, scene: 'markdown', query: 'variant=translated', size: [1040, 700], element: '.scene' },

  {
    out: 'images/editor-track-changes.png', scene: 'review', query: 'variant=track', size: [900, 400],
    async act(page) {
      await page.locator('[data-command="toggleTrackChanges"]').click();
      await selectText(page, '14');
      await page.keyboard.type('30');
      await wait(page);
      await page.locator('.rte-track-insert').first().click();
    },
  },
  { out: 'images/editor-version-diff.png', scene: 'review', query: 'variant=diff', size: [900, 480], async act(page) { await page.locator('[data-command="openVersionDiff"]').click(); } },
  { out: 'images/editor-accessibility-checker.png', scene: 'review', query: 'variant=a11y', size: [900, 560], async act(page) { await page.locator('[data-command="toggleA11yChecker"]').click(); await wait(page, 700); await page.getByText('does not say where it goes').first().click(); } },
  { out: 'images/editor-source-view.png', scene: 'review', query: 'variant=source', size: [900, 400], async act(page) { await page.locator('[data-command="toggleSourceView"]').click(); } },

  { out: 'packages/ui-core/docs/images/look-light.png', scene: 'look', size: [640, 900], element: '.scene' },
  { out: 'packages/ui-core/docs/images/look-dark.png', scene: 'look', query: 'theme=dark', size: [640, 900], element: '.scene' },
];

const wanted = (out) => !only.length || only.some((part) => out.includes(part));
const browser = await chromium.launch();
let failed = 0;
for (const { out, scene, query = '', size: [width, height], phone, element, act } of shots) {
  if (!wanted(out)) continue;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: !!phone, hasTouch: !!phone });
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  try {
    await page.goto(`${sandboxUrl}/readme/scenes.html?scene=${scene}&${query}`);
    await page.waitForSelector('#shot > *');
    await wait(page, 1500);
    await act?.(page);
    await wait(page, 700);
    const file = path.join(root, out);
    await (element ? page.locator(element) : page).screenshot({ path: file, caret: 'hide', animations: 'disabled' });
    console.log(`${problems.length ? 'WARN' : 'ok  '} ${out} ${problems.join(' | ')}`);
    if (problems.length) failed++;
  } catch (error) {
    failed++;
    console.log(`FAIL ${out}: ${error.message.split('\n').slice(0, 3).join(' ')}`);
    if (process.env.DEBUG_SHOTS) await page.screenshot({ path: path.join(process.env.DEBUG_SHOTS, path.basename(out)) });
  } finally {
    await page.close();
  }
}

// ---- the moving demo of the main README: the real editor, used with a real mouse and keyboard
if (wanted('images/editora-demo.gif')) {
  const page = await browser.newPage({ viewport: { width: 960, height: 420 }, deviceScaleFactor: 1 });
  const frames = [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'editora-demo-'));
  const frame = async (ms) => {
    const file = path.join(dir, `${String(frames.length).padStart(4, '0')}.png`);
    await page.screenshot({ path: file });
    frames.push([file, ms]);
  };
  let at = { x: 700, y: 330 };
  const move = async (x, y) => {
    const from = at;
    for (let i = 1; i <= 6; i++) {
      const t = 1 - (1 - i / 6) ** 3;
      at = { x: from.x + (x - from.x) * t, y: from.y + (y - from.y) * t };
      await page.mouse.move(at.x, at.y);
      await page.evaluate(({ x, y }) => { document.getElementById('pointer').style.transform = `translate(${x}px, ${y}px)`; }, at);
      await frame(45);
    }
  };
  const click = async (locator, options) => {
    const box = await locator.boundingBox();
    await move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.click(at.x, at.y, options);
    await wait(page, 160);
    await frame(420);
  };
  const type = async (text) => {
    for (const key of text) { await page.keyboard.type(key); await frame(65); }
  };
  await page.goto(`${sandboxUrl}/readme/index.html?example=react-document-editor`);
  await page.waitForSelector('.rte-content table');
  await page.addStyleTag({ content: '#shot { padding: 12px !important; } #pointer { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none; filter: drop-shadow(0 1px 1px rgb(0 0 0 / .35)); }' });
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<svg id="pointer" width="20" height="24" viewBox="0 0 20 24"><path d="M2 1v18l4.6-4.3 3 7 3.3-1.4-3-6.8H16z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>');
  });
  await wait(page, 1200);
  await page.evaluate(({ x, y }) => { document.getElementById('pointer').style.transform = `translate(${x}px, ${y}px)`; }, at);
  await frame(700);
  const last = page.locator('.rte-content > p').last();
  const box = await last.boundingBox();
  await move(box.x + 300, box.y + box.height / 2);
  await page.mouse.click(at.x, at.y);
  await page.keyboard.press('End');
  await type(' Then share it with the team.');
  await frame(400);
  await selectText(page, 'forecast');
  await wait(page, 150);
  await frame(500);
  await click(page.locator('[data-command="toggleBold"]').first());
  await selectText(page, 'board summary');
  await wait(page, 150);
  await frame(500);
  await click(page.locator('[data-command="toggleItalic"]').first());
  await click(page.locator('.rte-content td', { hasText: '2.5M' }), { clickCount: 2 });
  await page.keyboard.press('End');
  for (let i = 0; i < 2; i++) { await page.keyboard.press('Backspace'); await frame(110); }
  await type('9M');
  await frame(700);
  await selectText(page, '18%');
  await wait(page, 150);
  await frame(400);
  await click(page.locator('[data-command*="extColor"]').first());
  await wait(page, 300);
  await frame(1100);
  const swatches = page.locator('.rte-text-color-picker button').filter({ visible: true });
  const green = await swatches.evaluateAll((all) => all.findIndex((one) => /rgb\(21, 128, 61\)|#15803d/i.test(one.outerHTML + getComputedStyle(one).backgroundColor)));
  await click(swatches.nth(green));
  // Put the caret after the word, so its new colour shows.
  await page.evaluate(() => getSelection().collapseToEnd());
  await wait(page, 400);
  await frame(1800);
  await page.close();
  const list = path.join(dir, 'frames.json');
  fs.writeFileSync(list, JSON.stringify(frames));
  const out = path.join(root, 'images/editora-demo.gif');
  execFileSync('python3', [path.join(root, 'scripts/readme-examples/gif.py'), list, out], { stdio: 'inherit' });
  fs.rmSync(dir, { recursive: true });
  console.log(`ok   images/editora-demo.gif  ${(fs.statSync(out).size / 1024).toFixed(0)} KB, ${frames.length} frames`);
}

// ---- the workflow builder in its showcase app, light behind dark. WORKFLOW_URL is `npm run showcase -w @editora/workflow`.
if (wanted('packages/workflow/docs/images/hero.png') && process.env.WORKFLOW_URL) {
  const shoot = async (theme, width, height, act) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, colorScheme: theme });
    await page.goto(`${process.env.WORKFLOW_URL}/showcase/`);
    await page.evaluate((name) => { document.documentElement.dataset.theme = name; }, theme);
    await page.waitForSelector('[data-run]');
    await wait(page, 1500);
    await act?.(page);
    await wait(page, 700);
    const data = (await page.screenshot({ animations: 'disabled' })).toString('base64');
    await page.close();
    return `data:image/png;base64,${data}`;
  };
  const light = await shoot('light', 1440, 900);
  const dark = await shoot('dark', 1440, 900, async (page) => { await page.locator('[data-run]').first().click(); });
  const page = await browser.newPage({ viewport: { width: 1200, height: 750 }, deviceScaleFactor: 2 });
  const windowOf = (image, style, bar) => `<div style="position:absolute;border-radius:12px;overflow:hidden;box-shadow:0 24px 60px rgb(60 40 0/.35);${style}"><div style="height:24px;background:${bar};display:flex;gap:6px;align-items:center;padding-left:11px">${['#ff5f57', '#febc2e', '#28c840'].map((colour) => `<i style="width:8px;height:8px;border-radius:50%;background:${colour}"></i>`).join('')}</div><img src="${image}" style="display:block;width:100%"></div>`;
  await page.setContent(`<body style="margin:0;height:750px;position:relative;background:linear-gradient(160deg,#fff0c9,#f3cd6c 45%,#e4b03c)">${windowOf(light, 'left:48px;top:40px;width:885px', '#f3f3f3')}${windowOf(dark, 'left:400px;top:252px;width:755px', '#1b1b1d')}`);
  await wait(page, 400);
  await page.screenshot({ path: path.join(root, 'packages/workflow/docs/images/hero.png') });
  await page.close();
  console.log('ok   packages/workflow/docs/images/hero.png');
}

await browser.close();
process.exit(failed ? 1 : 0);
