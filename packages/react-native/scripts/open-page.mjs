// Opens the built page in a browser, standing in for the native side.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

export const playwright = createRequire(import.meta.url)(process.argv[2] ? resolve(process.argv[2]) : 'playwright-core');
const source = readFileSync(new URL('../src/editorPage.generated.ts', import.meta.url), 'utf8');
export const html = JSON.parse(source.slice(source.indexOf('string = ') + 9).trim().replace(/;$/, ''));

export const base = { html: '<p>Hello world</p>', editable: true, placeholder: 'Write', theme: 'light', autoHeight: false };

export async function open(browser, config = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 600 }, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  page.setDefaultTimeout(4000);
  // Opening it is not what is checked, and takes long on a busy machine.
  const opening = { timeout: 30_000 };
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  await page.addInitScript(() => {
    window.__messages = [];
    window.ReactNativeWebView = { postMessage: (data) => window.__messages.push(JSON.parse(data)) };
  });
  await page.route('http://page.test/**', (route) => route.fulfill({ contentType: 'text/html', body: html }));
  try {
    await page.goto('http://page.test/', opening);
  } catch (error) {
    await context.close();
    throw error;
  }
  const send = (message) => page.evaluate((m) => window.__editora.receive(m), message);
  const messages = (type) => page.evaluate((t) => window.__messages.filter((m) => m.type === t), type);
  await send({ type: 'init', config: { ...base, ...config } });
  await page.waitForFunction(() => window.__messages.some((m) => m.type === 'ready'), undefined, opening);
  let id = 0;
  const editor = {
    page, errors, send, messages,
    run: async (name, value) => {
      await send({ type: 'command', name, value });
      await page.waitForTimeout(60);
    },
    html: async () => {
      const current = ++id;
      await send({ type: 'getHTML', id: current });
      return (await messages('html')).find((m) => m.id === current).html;
    },
    state: async () => (await page.waitForTimeout(60), (await messages('state')).at(-1).state),
    select: async (from, to, selector = '.editora-content p') => {
      await page.evaluate(([f, t, s]) => {
        const node = document.querySelector(s).firstChild;
        document.querySelector('.editora-content').focus();
        document.getSelection().setBaseAndExtent(node, f, node, t);
      }, [from, to, selector]);
      await page.waitForTimeout(60);
    },
    /** Waits until the state is what `test` wants. */
    until: async (test) => {
      const end = Date.now() + 4000;
      let state = await editor.state();
      while (!test(state) && Date.now() < end) state = await editor.state();
      return state;
    },
    /** The caret in the text that begins with `text`. */
    cell: async (text, offset = 1) => {
      await page.evaluate(([t, o]) => {
        const content = document.querySelector('.editora-content');
        content.focus();
        const texts = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
        let node = texts.nextNode();
        while (node && !node.data.startsWith(t)) node = texts.nextNode();
        document.getSelection().collapse(node, Math.min(o, node.data.length));
      }, [text, offset]);
      await page.waitForTimeout(60);
    },
    /** A tap on the box of the checklist item with `text`. */
    box: async (text) => {
      const { x, y } = await page.locator('.editora-content li', { hasText: text }).boundingBox();
      await page.touchscreen.tap(x + 10, y + 12);
      await page.waitForTimeout(60);
    },
    /** How the editor hands `html` back. */
    loaded: (html) => html,
    paste: async (html, text) => {
      await page.evaluate(([h, t]) => {
        const data = new DataTransfer();
        data.setData('text/html', h);
        data.setData('text/plain', t);
        const node = document.getSelection().anchorNode;
        (node.nodeType === 3 ? node.parentElement : node).dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      }, [html, text]);
      await page.waitForTimeout(80);
    },
    close: () => context.close(),
  };
  return editor;
}
