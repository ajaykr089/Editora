import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { RichTextEditorElement } from '../RichTextEditor';
import { PluginLoader } from '../../config/PluginLoader';
import { BUILT_IN_PLUGIN_REGISTRY } from '../builtInPlugins';

// An editor inside a page's <form>. A <button> without a `type` is a submit button: the React editor's
// toolbar had none, so Bold or Undo submitted the page's form, and many plugin dialogs and panels drew
// such buttons too. The comment box, a form of its own inside the editor, let its submit event bubble
// to the page's form. Here `<editora-editor plugins="all">` sits in a form whose submits are counted:
// clicking every toolbar button, and one button of each kind in whatever that opens, must never submit
// it, and every one of those buttons must have a type.
// The `code` plugin needs @editora/light-code-editor built (CI builds before it tests).

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let form: HTMLFormElement;
let submits: string[] = [];
let clicking = '';
const onSubmit = (event: Event) => {
  event.preventDefault();
  submits.push(clicking);
};

/** Buttons that come from the editor: inside it, or on the page outside the form (dialogs, menus). */
function editorButtons(editor: HTMLElement): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll<HTMLButtonElement>('button')).filter(
    (button) => editor.contains(button) || !form.contains(button),
  );
}

function describeButton(button: HTMLButtonElement): string {
  const name =
    button.getAttribute('data-command') ||
    button.getAttribute('aria-label') ||
    button.getAttribute('title') ||
    button.textContent?.trim().slice(0, 30) ||
    '';
  return `${button.className || 'button'} "${name}"`;
}

function untyped(editor: HTMLElement): string[] {
  return editorButtons(editor)
    .filter((button) => !button.hasAttribute('type'))
    .map(describeButton);
}

async function mountAll(): Promise<HTMLElement> {
  const loader = new PluginLoader();
  for (const [name, factory] of Object.entries(BUILT_IN_PLUGIN_REGISTRY)) loader.register(name, factory);
  (RichTextEditorElement as any).__globalPluginLoader = loader;

  form = document.createElement('form');
  form.addEventListener('submit', onSubmit);
  const editor = document.createElement('editora-editor');
  editor.setAttribute('plugins', 'all');
  editor.innerHTML = '<p>Hello <strong>world</strong></p><table><tbody><tr><td>cell</td></tr></tbody></table>';
  const save = document.createElement('button');
  save.textContent = 'Save';
  save.className = 'page-save';
  form.append(editor, save);
  document.body.appendChild(form);

  // Every plugin loads first; with the other test files running alongside, that took more than 5 seconds now and then.
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline && !editor.querySelector('.editora-toolbar [data-command]')) await sleep(25);
  expect(editor.querySelector('.editora-toolbar [data-command]'), 'toolbar rendered').toBeTruthy();
  return editor;
}

function selectSomeText(editor: HTMLElement) {
  // Earlier commands rewrite the content, so look for any text left in it.
  const content = editor.querySelector('.editora-content');
  if (!content) return;
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  let text: Node | null = walker.nextNode();
  while (text && !text.textContent?.trim()) text = walker.nextNode();
  if (!text) return;
  const range = document.createRange();
  range.setStart(text, 0);
  range.setEnd(text, Math.min(5, text.textContent!.length));
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** Close whatever a click opened, so the next click starts clean. */
function closeOverlays() {
  (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

function click(button: HTMLButtonElement) {
  clicking = describeButton(button);
  button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  button.click();
}

describe('<editora-editor> inside a <form>', () => {
  const originalError = console.error;
  const originalGetComputedStyle = window.getComputedStyle;

  beforeAll(() => {
    (document as any).execCommand ??= () => false;
    (globalThis as any).ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    if (!(HTMLDialogElement.prototype as any).showModal) {
      (HTMLDialogElement.prototype as any).showModal = function () {
        this.setAttribute('open', '');
      };
      (HTMLDialogElement.prototype as any).close = function () {
        this.removeAttribute('open');
      };
    }
    // Positioning code measures ranges; jsdom has no layout.
    const rect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON() {} });
    (Range.prototype as any).getClientRects ??= () => [];
    (Range.prototype as any).getBoundingClientRect ??= rect;
    (Element.prototype as any).scrollIntoView ??= () => {};
    // jsdom resolves computed styles against every stylesheet the plugins inject, which made this test
    // take minutes. Nothing here depends on real styles: answer with the element's inline style.
    (window as any).getComputedStyle = (element: Element) =>
      (element as HTMLElement).style ?? document.createElement('div').style;
    if (!customElements.get('editora-editor')) customElements.define('editora-editor', RichTextEditorElement);
    // Plugins that reach for browser APIs jsdom lacks log errors; they are not what this test is about.
    console.error = () => {};
  });

  afterAll(() => {
    console.error = originalError;
    window.getComputedStyle = originalGetComputedStyle;
  });

  afterEach(() => {
    document.body.innerHTML = '';
    submits = [];
  });

  it('gives every button it renders a type', async () => {
    const editor = await mountAll();
    expect(untyped(editor)).toEqual([]);
  }, 60_000);

  it('never submits the page form from a toolbar button or a panel opened from one', async () => {
    const editor = await mountAll();
    const toolbarButtons = Array.from(
      editor.querySelectorAll<HTMLButtonElement>('.editora-toolbar button, .editora-toolbar-more-menu button'),
    );
    expect(toolbarButtons.length).toBeGreaterThan(50);

    const opened = new Set<string>();
    for (const button of toolbarButtons) {
      if (!button.isConnected) continue;
      selectSomeText(editor);
      const before = new Set(editorButtons(editor));
      try {
        click(button);
      } catch {
        // A command failing in jsdom is not this test's concern; a submit is.
      }
      await sleep(10);

      // Buttons the click brought up (a panel, a dialog, a menu): each must have a type, and clicking
      // them must not submit either. Clicking one may close the panel, so take them all first. Panels
      // such as special characters have hundreds of buttons of one kind: click one of each kind.
      const appeared = editorButtons(editor).filter((other) => !before.has(other));
      for (const other of appeared) {
        if (!other.hasAttribute('type')) opened.add(`untyped after ${describeButton(button)}: ${describeButton(other)}`);
      }
      const kinds = new Map<string, HTMLButtonElement>();
      for (const other of appeared) if (!kinds.has(other.className)) kinds.set(other.className, other);
      for (const other of kinds.values()) {
        if (!other.isConnected) continue;
        try {
          click(other);
        } catch {
          /* see above */
        }
      }
      await sleep(5);
      closeOverlays();
    }

    expect(submits).toEqual([]);
    expect([...opened]).toEqual([]);
    expect(untyped(editor)).toEqual([]);

    // The page's own submit button still submits.
    click(form.querySelector<HTMLButtonElement>('.page-save')!);
    expect(submits).toEqual(['page-save "Save"']);
  }, 120_000);

  it("posting a comment does not reach the page form's submit handler", async () => {
    // The comments panel is inside the editor and posts through a <form> of its own; that form's
    // submit event bubbled to the page's form, so posting a comment ran the page's submit handler.
    const editor = await mountAll();
    selectSomeText(editor);
    click(editor.querySelector<HTMLButtonElement>('.editora-toolbar [data-command="addComment"]')!);
    await sleep(10);

    const composer = editor.querySelector<HTMLFormElement>('form.rte-comment-composer');
    expect(composer, 'comment composer inside the editor').toBeTruthy();
    expect(form.contains(composer)).toBe(true);
    const textarea = composer!.querySelector('textarea')!;
    textarea.value = 'Looks good';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    const post = composer!.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(post.disabled).toBe(false);
    click(post);
    await sleep(10);

    expect(submits).toEqual([]);
    expect(editor.querySelector('.rte-comment-composer')).toBeNull();
  }, 60_000);
});
