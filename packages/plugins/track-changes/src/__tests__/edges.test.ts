import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { TrackChangesPlugin, type TrackChangesPluginOptions } from '../TrackChangesPlugin.native';
import { flattenContent, insertedSpan } from '../structure';
import { EDITOR_PLUGINS } from '../../../shared/editorPlugins';

// Paragraph breaks, and the edits the browser makes itself (paste, drop, IME composition, autocorrect).

const INS = (author: string, html: string) =>
  `<span class="rte-track-insert" data-track-change="insert" contenteditable="false" data-track-author="${author}">${html}</span>`;
const DEL = (author: string, html: string) =>
  `<span class="rte-track-delete" data-track-change="delete" contenteditable="false" data-track-author="${author}">${html}</span>`;
const PARA = (kind: 'split' | 'join', author: string) =>
  `<span class="rte-track-para" data-track-change="${kind}" contenteditable="false" data-track-author="${author}"></span>`;

// jsdom has no DataTransfer and no execCommand: minimal stand-ins that behave like the browser's for these tests.
class FakeDataTransfer {
  private data = new Map<string, string>();
  files: File[] = [];
  items = { add: (file: File) => this.files.push(file) };
  setData(type: string, value: string) { this.data.set(type, value); }
  getData(type: string) { return this.data.get(type) ?? ''; }
  get types() { return Array.from(this.data.keys()); }
}

function caretRange(): Range {
  return window.getSelection()!.getRangeAt(0);
}

function placeCaret(node: Node, offset: number) {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
}

function blockOf(node: Node): HTMLElement {
  let current: Node | null = node;
  while (current && !(current instanceof HTMLElement && /^(P|LI|H[1-6])$/.test(current.tagName))) current = current.parentNode;
  return current as HTMLElement;
}

/** insertParagraph / insertLineBreak / insertHTML / insertText as a browser does them, enough for these tests. */
function execCommand(command: string, _ui?: boolean, value?: string): boolean {
  const range = caretRange();
  if (command === 'insertParagraph') {
    range.deleteContents();
    const block = blockOf(range.startContainer);
    const tail = document.createRange();
    tail.setStart(range.startContainer, range.startOffset);
    tail.setEnd(block, block.childNodes.length);
    const rest = tail.extractContents();
    const next = document.createElement(block.tagName.toLowerCase());
    next.appendChild(rest);
    if (!next.textContent) next.innerHTML = '<br>';
    if (!block.textContent && !block.querySelector('br, span')) block.innerHTML = '<br>';
    block.after(next);
    placeCaret(next, 0);
    return true;
  }
  if (command === 'insertLineBreak') {
    const br = document.createElement('br');
    range.insertNode(br);
    const after = document.createRange();
    after.setStartAfter(br);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(after);
    return true;
  }
  if (command === 'insertHTML' || command === 'insertText') {
    range.deleteContents();
    const block = blockOf(range.startContainer);
    const template = document.createElement('template');
    template.innerHTML = command === 'insertText' ? (value ?? '').replace(/</g, '&lt;') : value ?? '';
    const fragment = template.content;
    const blocks = Array.from(fragment.children).filter((child) => child.tagName === 'P');
    if (blocks.length > 1 && block) {
      // Paragraphs pasted mid-paragraph: the first joins the text before the caret, the last the text after it.
      const tail = document.createRange();
      tail.setStart(range.startContainer, range.startOffset);
      tail.setEnd(block, block.childNodes.length);
      const rest = tail.extractContents();
      while (blocks[0].firstChild) block.appendChild(blocks[0].firstChild);
      let previous: Element = block;
      blocks.slice(1).forEach((paragraph) => {
        previous.after(paragraph);
        previous = paragraph;
      });
      const caretAt = previous.childNodes.length;
      previous.appendChild(rest);
      placeCaret(previous, caretAt);
      return true;
    }
    // Pasting into an empty line replaces its placeholder <br>.
    if (block && block.childNodes.length === 1 && block.firstChild?.nodeName === 'BR') block.innerHTML = '';
    const nodes = Array.from(fragment.childNodes).flatMap((node) => (node instanceof HTMLElement && node.tagName === 'P' ? Array.from(node.childNodes) : [node]));
    const holder = document.createDocumentFragment();
    nodes.forEach((node) => holder.appendChild(node));
    const last = holder.lastChild;
    const target = block && !block.contains(range.startContainer) ? block : null;
    if (target) target.appendChild(holder);
    else caretRange().insertNode(holder);
    if (last) {
      const after = document.createRange();
      after.setStartAfter(last);
      window.getSelection()!.removeAllRanges();
      window.getSelection()!.addRange(after);
    }
    return true;
  }
  return false;
}

beforeAll(() => {
  (globalThis as any).DataTransfer = FakeDataTransfer;
  (document as any).execCommand = execCommand;
});

const history: Array<{ before: string; after: string }> = [];

function editor(html: string, options: TrackChangesPluginOptions = { author: 'Bob' }, track = true) {
  const plugin = TrackChangesPlugin({ includeTimestamp: false, ...options });
  const root = document.createElement('div');
  root.setAttribute('data-editora-editor', 'true');
  (root as any)[EDITOR_PLUGINS] = [plugin];
  const content = document.createElement('div');
  content.className = 'rte-content';
  content.setAttribute('contenteditable', 'true');
  content.innerHTML = html;
  root.appendChild(content);
  document.body.appendChild(root);
  const context = { contentElement: content };
  const run = (command: string, value?: unknown) => (plugin.commands as any)[command](value, context);
  if (track && options.role !== 'reviewer') expect(run('toggleTrackChanges')).toBe(true);
  else if (options.role === 'reviewer') run('toggleTrackChanges');
  return { content, run };
}

/** A host editor's paste handler (the core's): inserts the clipboard's HTML and records one history step. */
function withHostPaste(content: HTMLElement) {
  content.addEventListener('paste', (event) => {
    const data = (event as ClipboardEvent).clipboardData!;
    event.preventDefault();
    const before = content.innerHTML;
    execCommand('insertHTML', false, data.getData('text/html') || data.getData('text/plain'));
    (window as any).execEditorCommand?.('recordDomTransaction', content, before, content.innerHTML);
  });
}

function text(root: Node, value: string): Text {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) if ((node as Text).data.includes(value)) return node as Text;
  throw new Error(`no "${value}"`);
}

function beforeinput(content: HTMLElement, inputType: string, init: Omit<Partial<InputEventInit>, 'dataTransfer'> & { dataTransfer?: any } = {}) {
  const event = new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true, data: init.data });
  if (init.dataTransfer) Object.defineProperty(event, 'dataTransfer', { value: init.dataTransfer });
  content.dispatchEvent(event);
  return event;
}

function paste(content: HTMLElement, html: string, plain = html.replace(/<[^>]+>/g, '')) {
  const data = new FakeDataTransfer();
  if (html) data.setData('text/html', html);
  data.setData('text/plain', plain);
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: data });
  content.dispatchEvent(event);
  return event;
}

const strip = (html: string) => html.replace(/ data-track-time="[^"]*"/g, '');

afterEach(() => {
  document.querySelectorAll('.rte-track-card').forEach((card) => card.remove());
  document.body.innerHTML = '';
  history.length = 0;
  delete (window as any).execEditorCommand;
  vi.useRealTimers();
});

describe('paragraph breaks', () => {
  it('Enter in the middle of a comment leaves its id with the first half', () => {
    const { content } = editor('<p>One <span id="a1" class="rte-comment-anchor" data-comment-id="c1">two</span></p>');
    placeCaret(content.querySelector('#a1')!.firstChild!, 2);
    beforeinput(content, 'insertParagraph');
    const anchors = Array.from(content.querySelectorAll('.rte-comment-anchor'));
    expect(anchors.map((anchor) => [anchor.id, anchor.getAttribute('data-comment-id'), anchor.textContent])).toEqual([['a1', 'c1', 'tw'], ['', 'c1', 'o']]);
  });

  it('marks a break added with Enter, and rejecting it joins the paragraphs again', () => {
    const { content, run } = editor('<p>hello world</p>');
    placeCaret(text(content, 'hello'), 6);
    beforeinput(content, 'insertParagraph');
    expect(content.innerHTML).toBe(`<p>hello </p><p>${PARA('split', 'Bob')}world</p>`);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>hello world</p>');
  });

  it('accepting an added break keeps both paragraphs', () => {
    const { content, run } = editor('<p>hello world</p>');
    placeCaret(text(content, 'hello'), 6);
    beforeinput(content, 'insertParagraph');
    run('acceptAllTrackChanges');
    expect(content.innerHTML).toBe('<p>hello </p><p>world</p>');
  });

  it('Backspace right after your own Enter takes the break back', () => {
    const { content } = editor('<p>hello world</p>');
    placeCaret(text(content, 'hello'), 6);
    beforeinput(content, 'insertParagraph');
    beforeinput(content, 'deleteContentBackward');
    expect(content.innerHTML).toBe('<p>hello world</p>');
  });

  it('Backspace at the start of a paragraph marks the break removed, and moves the caret before it', () => {
    const { content, run } = editor('<p>one</p><p>two</p>');
    placeCaret(text(content, 'two'), 0);
    beforeinput(content, 'deleteContentBackward');
    expect(content.innerHTML).toBe(`<p>one</p><p>${PARA('join', 'Bob')}two</p>`);
    const caret = caretRange();
    expect(content.querySelector('p')!.contains(caret.startContainer) || caret.startContainer === content.querySelector('p')).toBe(true);
    run('acceptAllTrackChanges');
    expect(content.innerHTML).toBe('<p>onetwo</p>');
  });

  it('rejecting a removed break leaves the paragraphs as they were', () => {
    const { content, run } = editor('<p>one</p><p>two</p>');
    placeCaret(text(content, 'two'), 0);
    beforeinput(content, 'deleteContentBackward');
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>one</p><p>two</p>');
  });

  it('Delete at the end of a paragraph marks the break after it removed', () => {
    const { content } = editor('<p>one</p><p>two</p>');
    placeCaret(text(content, 'one'), 3);
    beforeinput(content, 'deleteContentForward');
    expect(content.innerHTML).toBe(`<p>one</p><p>${PARA('join', 'Bob')}two</p>`);
  });

  it('Backspace at the start of the first paragraph does nothing', () => {
    const { content } = editor('<p>one</p>');
    placeCaret(text(content, 'one'), 0);
    expect(beforeinput(content, 'deleteContentBackward').defaultPrevented).toBe(true);
    expect(content.innerHTML).toBe('<p>one</p>');
  });

  it('Backspace past deleted text at the start of a paragraph reaches the break', () => {
    const { content } = editor(`<p>one</p><p>${DEL('Ana', 'old')}two</p>`);
    placeCaret(text(content, 'two'), 0);
    beforeinput(content, 'deleteContentBackward');
    expect(content.innerHTML).toBe(`<p>one</p><p>${PARA('join', 'Bob')}${DEL('Ana', 'old')}two</p>`);
  });

  it("removing another reviewer's added break marks it removed rather than undoing their change", () => {
    const { content, run } = editor(`<p>one</p><p>${PARA('split', 'Ana')}two</p>`);
    const p = content.querySelectorAll('p')[1];
    placeCaret(p, 1);
    beforeinput(content, 'deleteContentBackward');
    expect(content.innerHTML).toBe(`<p>one</p><p>${PARA('split', 'Ana')}${PARA('join', 'Bob')}two</p>`);
    run('acceptAllTrackChanges');
    expect(content.innerHTML).toBe('<p>onetwo</p>');
  });

  it('Enter at the end of a paragraph, then typing, fills the new line without its placeholder', () => {
    const { content, run } = editor('<p>one</p><p>two</p>');
    placeCaret(text(content, 'one'), 3);
    beforeinput(content, 'insertParagraph');
    expect(content.innerHTML).toBe(`<p>one</p><p>${PARA('split', 'Bob')}<br></p><p>two</p>`);
    beforeinput(content, 'insertText', { data: 'mid' });
    expect(content.innerHTML).toBe(`<p>one</p><p>${PARA('split', 'Bob')}${INS('Bob', 'mid')}</p><p>two</p>`);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>one</p><p>two</p>');
  });

  it('Enter twice, then Backspace twice, takes both breaks back', () => {
    const { content } = editor('<p>hello world</p>');
    placeCaret(text(content, 'hello'), 6);
    beforeinput(content, 'insertParagraph');
    beforeinput(content, 'insertParagraph');
    expect(content.querySelectorAll('p')).toHaveLength(3);
    beforeinput(content, 'deleteContentBackward');
    beforeinput(content, 'deleteContentBackward');
    expect(content.innerHTML).toBe('<p>hello world</p>');
  });

  it('Backspace in an empty line marks its break removed rather than its placeholder deleted', () => {
    const { content, run } = editor('<p>one</p><p><br></p><p>two</p>');
    placeCaret(content.querySelectorAll('p')[1], 0);
    beforeinput(content, 'deleteContentBackward');
    expect(content.innerHTML).toBe(`<p>one</p><p>${PARA('join', 'Bob')}<br></p><p>two</p>`);
    run('acceptAllTrackChanges');
    expect(content.innerHTML).toBe('<p>one</p><p>two</p>');
  });

  it('Enter in a table cell, a code block or a caption adds a tracked line break, not an untracked paragraph', () => {
    const { content, run } = editor('<table><tbody><tr><td>hello world</td></tr></tbody></table><pre>a = 1</pre>');
    let calls = 0;
    (document as any).execCommand = () => {
      calls += 1;
      return true;
    };
    try {
      placeCaret(text(content, 'hello'), 6);
      beforeinput(content, 'insertParagraph');
      placeCaret(text(content, 'a = 1'), 5);
      beforeinput(content, 'insertParagraph');
    } finally {
      (document as any).execCommand = execCommand;
    }
    expect(calls).toBe(0);
    expect(content.innerHTML).toBe(
      `<table><tbody><tr><td>hello ${INS('Bob', '<br>')}world</td></tr></tbody></table><pre>a = 1${INS('Bob', '<br>')}<br></pre>`,
    );
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<table><tbody><tr><td>hello world</td></tr></tbody></table><pre>a = 1</pre>');
  });

  it('ignores the beforeinput WebKit fires for its own execCommand, so Enter outside a paragraph runs once', () => {
    const { content } = editor('hello world');
    let calls = 0;
    (document as any).execCommand = (command: string) => {
      calls += 1;
      if (calls > 5) throw new Error('re-entered');
      content.dispatchEvent(new InputEvent('beforeinput', { inputType: command, bubbles: true, cancelable: true }));
      return true;
    };
    try {
      placeCaret(text(content, 'hello'), 6);
      beforeinput(content, 'insertParagraph');
    } finally {
      (document as any).execCommand = execCommand;
    }
    expect(calls).toBe(1);
  });

  it('splits a heading at its end into a paragraph, and the formatting run without leaving it empty', () => {
    const { content, run } = editor('<h2>Title</h2><p><b>bold</b> rest</p>');
    placeCaret(text(content, 'Title'), 5);
    beforeinput(content, 'insertParagraph');
    expect(content.innerHTML).toBe(`<h2>Title</h2><p>${PARA('split', 'Bob')}<br></p><p><b>bold</b> rest</p>`);
    placeCaret(text(content, 'bold'), 4);
    beforeinput(content, 'insertParagraph');
    expect(content.innerHTML).toBe(`<h2>Title</h2><p>${PARA('split', 'Bob')}<br></p><p><b>bold</b></p><p>${PARA('split', 'Bob')} rest</p>`);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<h2>Title</h2><p><b>bold</b> rest</p>');
  });

  it('splits a list item into two items, and rejecting joins them', () => {
    const { content, run } = editor('<ul><li>one two</li></ul>');
    placeCaret(text(content, 'one'), 4);
    beforeinput(content, 'insertParagraph');
    expect(content.innerHTML).toBe(`<ul><li>one </li><li>${PARA('split', 'Bob')}two</li></ul>`);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<ul><li>one two</li></ul>');
  });

  it('Enter at the start of a paragraph that already has a ¶ keeps it with that paragraph', () => {
    const { content } = editor(`<p>one</p><p>${PARA('split', 'Ana')}two</p>`);
    placeCaret(text(content, 'two'), 0);
    beforeinput(content, 'insertParagraph');
    expect(content.innerHTML).toBe(`<p>one</p><p>${PARA('split', 'Ana')}<br></p><p>${PARA('split', 'Bob')}two</p>`);
  });

  it('does not re-type a paste the host inserts with execCommand (WebKit fires beforeinput for it)', () => {
    const { content } = editor('<p>start end</p>');
    content.addEventListener('paste', (event) => {
      event.preventDefault();
      const value = (event as ClipboardEvent).clipboardData!.getData('text/plain');
      content.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: value, bubbles: true, cancelable: true }));
      execCommand('insertText', false, value);
    });
    placeCaret(text(content, 'start'), 6);
    paste(content, '', 'a\nb ');
    expect(content.querySelectorAll('[data-track-change="insert"]')).toHaveLength(1);
    expect(content.textContent).toBe('start a\nb end');
  });

  it.each([
    ['a line break', 'a<br>', 'word', '', 'a<br>X'],
    ['a picture', '<img src="data:image/png;base64,AA==">', 'word', '', '<img src="data:image/png;base64,AA==">X'],
    ['bold text', '<b>bold </b>', 'word', '', '<b>bold </b>X'],
    ['nothing, with a line after it', '', 'word', '<br>b', 'X<br>b'],
  ])('text typed over your own, after %s, stays in its place', (_name, before, word, following, result) => {
    const { content } = editor(`<p>one ${INS('Bob', before + word + following)} two</p>`);
    const node = text(content, 'word');
    window.getSelection()!.setBaseAndExtent(node, 0, node, 4);
    beforeinput(content, 'insertText', { data: 'X' });
    expect(content.innerHTML.replace(/<\/span><span[^>]*data-track-change="insert"[^>]*>/g, '')).toBe(`<p>one ${INS('Bob', result)} two</p>`);
  });

  it('marks a line break (Shift+Enter) as inserted', () => {
    const { content, run } = editor('<p>one two</p>');
    placeCaret(text(content, 'one'), 4);
    beforeinput(content, 'insertLineBreak');
    expect(content.innerHTML).toBe(`<p>one ${INS('Bob', '<br>')}two</p>`);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>one two</p>');
  });

  it('Return on an iPhone starts a paragraph although its keyboard reports Shift, for the capitals it turned on', () => {
    const own = ['vendor', 'maxTouchPoints'].map((name) => [name, Object.getOwnPropertyDescriptor(navigator, name)] as const);
    Object.defineProperty(navigator, 'vendor', { configurable: true, value: 'Apple Computer, Inc.' });
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 5 });
    try {
      const { content } = editor('<p>one</p>');
      placeCaret(text(content, 'one'), 3);
      const press = (key: string, shiftKey: boolean) => content.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));
      press('Enter', false);
      beforeinput(content, 'insertParagraph');
      press('Enter', true);
      beforeinput(content, 'insertParagraph');
      expect(content.querySelectorAll('p')).toHaveLength(3);
      press('Shift', true);
      press('Enter', true);
      beforeinput(content, 'insertParagraph');
      expect(content.querySelectorAll('p')).toHaveLength(3);
    } finally {
      own.forEach(([name, was]) => (was ? Object.defineProperty(navigator, name, was) : delete (navigator as any)[name]));
    }
  });

  it('a line break at the end of a paragraph holds the new line open', () => {
    const { content, run } = editor('<p>one</p>');
    placeCaret(text(content, 'one'), 3);
    beforeinput(content, 'insertLineBreak');
    expect(content.innerHTML).toBe(`<p>one${INS('Bob', '<br>')}<br></p>`);
    beforeinput(content, 'insertText', { data: 'x' });
    expect(content.innerHTML).toBe(`<p>one${INS('Bob', '<br>x')}</p>`);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>one</p>');
  });

  it('rejecting only the text typed into a new paragraph keeps the paragraph until its break is decided', () => {
    const { content, run } = editor('<p>one</p>');
    placeCaret(text(content, 'one'), 3);
    beforeinput(content, 'insertParagraph');
    beforeinput(content, 'insertText', { data: 'two' });
    run('rejectTrackChange', content.querySelector('.rte-track-insert'));
    expect(content.innerHTML).toBe(`<p>one</p><p>${PARA('split', 'Bob')}<br></p>`);
    run('rejectTrackChange', content.querySelector('.rte-track-para'));
    expect(content.innerHTML).toBe('<p>one</p>');
  });

  it('Enter over a selection marks it deleted, then the break added', () => {
    const { content, run } = editor('<p>one two three</p>');
    const node = text(content, 'one');
    const range = document.createRange();
    range.setStart(node, 4);
    range.setEnd(node, 8);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    beforeinput(content, 'insertParagraph');
    expect(content.textContent).toBe('one two three');
    expect(content.querySelectorAll('p')).toHaveLength(2);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>one two three</p>');
  });
});

describe('paste', () => {
  it('pastes through the host editor and marks what it added', () => {
    const { content, run } = editor('<p>start end</p>');
    withHostPaste(content);
    placeCaret(text(content, 'start'), 6);
    paste(content, '<b>bold</b> ');
    expect(content.innerHTML).toBe(`<p>start ${INS('Bob', '<b>bold</b> ')}end</p>`);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>start end</p>');
  });

  it('marks a pasted run in the formatting the clipboard brought as one change', () => {
    const { content } = editor('<p>start end</p>');
    withHostPaste(content);
    placeCaret(text(content, 'start'), 6);
    paste(content, '<span style="color: red;">a <span class="sp"> </span><b>b</b> c</span>');
    expect(content.querySelectorAll('[data-track-change="insert"]')).toHaveLength(1);
    expect(content.innerHTML).toBe(`<p>start ${INS('Bob', '<span style="color: red;">a <span class="sp"> </span><b>b</b> c</span>')}end</p>`);
  });

  it('marks pasted paragraphs, with the new breaks, and rejecting restores the paragraph', () => {
    const { content, run } = editor('<p>start end</p>');
    withHostPaste(content);
    placeCaret(text(content, 'start'), 6);
    paste(content, '<p>one</p><p>two</p>');
    expect(strip(content.innerHTML)).toBe(`<p>start ${INS('Bob', 'one')}</p><p>${PARA('split', 'Bob')}${INS('Bob', 'two')}end</p>`);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>start end</p>');
  });

  describe('paragraphs pasted at the start of a paragraph', () => {
    const START = '<p>before</p><h2 class="x">start end</h2><p>after</p>';
    // What the browsers leave: the first pasted paragraph on its own, the last one joined to the text that was there.
    const PASTED = `<p>before</p><p>${INS('Bob', 'one')}</p><p>${PARA('split', 'Bob')}${INS('Bob', 'two')}</p>` +
      `<h2 class="x">${PARA('split', 'Bob')}${INS('Bob', 'three')}start end</h2><p>after</p>`;

    it('go without a trace when rejected, all at once or one by one in any order', () => {
      const { content, run } = editor(PASTED);
      run('rejectAllTrackChanges');
      expect(content.innerHTML).toBe(START);

      const count = content.ownerDocument.createRange().createContextualFragment(PASTED).querySelectorAll('[data-track-change]').length;
      for (let first = 0; first < count; first += 1) {
        for (const step of [1, count - 1]) {
          const { content: next, run: resolve } = editor(PASTED);
          const markers = Array.from(next.querySelectorAll('[data-track-change]'));
          markers.forEach((_, i) => resolve('rejectTrackChange', markers[(first + i * step) % count]));
          expect(next.innerHTML, `from ${first}, step ${step}`).toBe(START);
        }
      }
    });

    it('stay when accepted', () => {
      const { content, run } = editor(PASTED);
      run('acceptAllTrackChanges');
      expect(content.innerHTML).toBe('<p>before</p><p>one</p><p>two</p><h2 class="x">threestart end</h2><p>after</p>');
    });
  });

  it('accepts a deletion from the start of a paragraph into the next without joining the one before', () => {
    const { content, run } = editor(`<p>before</p><p>${DEL('Bob', 'one')}</p><p>${PARA('join', 'Bob')}${DEL('Bob', 'tw')}o</p>`);
    run('acceptAllTrackChanges');
    expect(content.innerHTML).toBe('<p>before</p><p>o</p>');
  });

  it('marks a selection that a paste replaces deleted', () => {
    const { content, run } = editor('<p>keep old keep</p>');
    withHostPaste(content);
    const node = text(content, 'old');
    const range = document.createRange();
    range.setStart(node, 5);
    range.setEnd(node, 8);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    paste(content, 'new');
    expect(content.innerHTML).toBe(`<p>keep ${DEL('Bob', 'old')}${INS('Bob', 'new')} keep</p>`);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>keep old keep</p>');
  });

  it.each([
    ['text', 'two', '<p>two</p>'],
    ['paragraphs', '<p>two</p><p>three</p>', '<p>two</p><p>three</p>'],
    ['a list', '<ul><li>two</li><li>three</li></ul>', '<ul><li>two</li><li>three</li></ul>'],
    ['a heading and text', '<h3>two</h3><p>three</p>', '<h3>two</h3><p>three</p>'],
    ['a table', '<table><tbody><tr><td>two</td></tr></tbody></table>', '<table><tbody><tr><td>two</td></tr></tbody></table>'],
  ])('%s pasted on an empty line: rejecting gives the empty line back, accepting keeps the paste', (_name, pasted, accepted) => {
    const start = '<p>one</p><p><br></p><p>end</p>';
    // What the editor's own paste handling makes of it.
    const setup = () => {
      const all = editor(start);
      const { content } = all;
      content.addEventListener('paste', (event) => {
        event.preventDefault();
        const line = content.children[1];
        line.outerHTML = pasted.startsWith('<') ? pasted : `<p>${pasted}</p>`;
      });
      placeCaret(content.children[1], 0);
      paste(content, pasted);
      expect(content.querySelector('[data-track-change]')).not.toBeNull();
      return all;
    };
    const rejected = setup();
    rejected.run('rejectAllTrackChanges');
    expect(rejected.content.innerHTML).toBe(start);
    const kept = setup();
    kept.run('acceptAllTrackChanges');
    expect(kept.content.innerHTML).toBe(`<p>one</p>${accepted}<p>end</p>`);
  });

  it('text typed on an empty line leaves the line when it is rejected', () => {
    const { content, run } = editor('<p>one</p><p><br></p>');
    placeCaret(content.children[1], 0);
    beforeinput(content, 'insertText', { data: 'x' });
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>one</p><p><br></p>');
  });

  it('a list pasted at the top of a quote leaves nothing behind when it is rejected', () => {
    const { content, run } = editor(
      `<blockquote><ul><li>${PARA('split', 'Bob')}${INS('Bob', 'a')}</li></ul><p>Head</p></blockquote>`,
    );
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<blockquote><p>Head</p></blockquote>');
  });

  it('marks a paste into an empty line', () => {
    const { content } = editor('<p>one</p><p><br></p>');
    withHostPaste(content);
    placeCaret(content.querySelectorAll('p')[1], 0);
    paste(content, 'two');
    expect(content.innerHTML).toBe(`<p>one</p><p>${INS('Bob', 'two')}</p>`);
  });

  it('is one Undo step: the host and the plugin record one change', () => {
    const recorded: Array<[string, string]> = [];
    (window as any).execEditorCommand = (command: string, _el: unknown, before: string, after: string) => {
      if (command === 'recordDomTransaction') recorded.push([before, after]);
      return true;
    };
    const { content } = editor('<p>start end</p>');
    withHostPaste(content);
    placeCaret(text(content, 'start'), 6);
    const before = content.innerHTML;
    paste(content, 'new ');
    expect(recorded).toEqual([[before, content.innerHTML]]);
  });

  it('inserts the text itself when nothing on the page pastes it', () => {
    const { content } = editor('<p>start end</p>');
    placeCaret(text(content, 'start'), 6);
    paste(content, '', 'plain ');
    expect(content.innerHTML).toBe(`<p>start ${INS('Bob', 'plain ')}end</p>`);
  });

  it('leaves a paste alone when tracking is off', () => {
    const { content } = editor('<p>start end</p>', { author: 'Bob' }, false);
    withHostPaste(content);
    placeCaret(text(content, 'start'), 6);
    paste(content, 'new ');
    expect(content.innerHTML).toBe('<p>start new end</p>');
  });
});

/** The text before the caret. */
function flatCaret(content: HTMLElement): string {
  const range = window.getSelection()!.getRangeAt(0).cloneRange();
  range.setStart(content, 0);
  return range.toString();
}

describe('edits the browser makes itself', () => {
  it('marks text composed with an IME once composition ends, and does not cancel the composition', () => {
    vi.useFakeTimers();
    const { content } = editor('<p>ab</p>');
    const node = text(content, 'ab');
    placeCaret(node, 1);
    content.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    const composing = beforeinput(content, 'insertCompositionText', { data: 'に' });
    expect(composing.defaultPrevented).toBe(false);
    // The browser writes the composed text.
    node.insertData(1, '日本');
    placeCaret(node, 3);
    content.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '日本' }));
    vi.runAllTimers();
    expect(content.innerHTML).toBe(`<p>a${INS('Bob', '日本')}b</p>`);
  });

  /** Composes over [from, to) of `node`, which is selected when a composition starts there, and leaves `result` in it. */
  function compose(content: HTMLElement, node: Text, from: number, to: number, result: string): void {
    const range = document.createRange();
    range.setStart(node, from);
    range.setEnd(node, to);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    const before = content.innerHTML;
    content.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: range.toString() }));
    // Changing the document under the keyboard makes it drop letters.
    expect(content.innerHTML).toBe(before);
    node.replaceData(from, to - from, result);
    placeCaret(node, from + result.length);
    content.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: result }));
  }

  it('marks a selection that composition replaces deleted, once composition ends', () => {
    vi.useFakeTimers();
    const { content, run } = editor('<p>abc</p>');
    compose(content, text(content, 'abc'), 1, 2, '字');
    vi.runAllTimers();
    expect(content.innerHTML).toBe(`<p>a${DEL('Bob', 'b')}${INS('Bob', '字')}c</p>`);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>abc</p>');
  });

  it('leaves a word alone that a phone keyboard only picked up', () => {
    vi.useFakeTimers();
    const { content } = editor('<p>One two</p>');
    compose(content, text(content, 'One'), 4, 7, 'two');
    vi.runAllTimers();
    expect(content.innerHTML).toBe('<p>One two</p>');
  });

  it('marks only what changed in a word a phone keyboard picked up', () => {
    vi.useFakeTimers();
    const longer = editor('<p>One two</p>').content;
    compose(longer, text(longer, 'One'), 4, 7, 'twos');
    vi.runAllTimers();
    expect(longer.innerHTML).toBe(`<p>One two${INS('Bob', 's')}</p>`);

    const shorter = editor('<p>One <b>two</b> x</p>').content;
    compose(shorter, text(shorter, 'two'), 0, 3, 't');
    vi.runAllTimers();
    expect(shorter.innerHTML).toBe(`<p>One <b>t${DEL('Bob', 'wo')}</b> x</p>`);
  });

  it('does not mark the space before a composed word when the browser rewrites it', () => {
    vi.useFakeTimers();
    const { content } = editor('<p>a\u00A0</p>');
    compose(content, text(content, 'a'), 1, 2, ' b');
    vi.runAllTimers();
    expect(content.innerHTML).toBe(`<p>a ${INS('Bob', 'b')}</p>`);
  });

  it('tracks a word composed before the one ahead of it was marked', () => {
    vi.useFakeTimers();
    const { content } = editor('<p>a</p>');
    const node = text(content, 'a');
    compose(content, node, 1, 1, ' b');
    compose(content, node, 3, 3, ' c');
    vi.runAllTimers();
    expect(content.innerHTML).toBe(`<p>a${INS('Bob', ' b c')}</p>`);
  });

  it('leaves the caret after the ¶ when a word and Enter come as one', () => {
    vi.useFakeTimers();
    const { content } = editor('<p>a</p>');
    const node = text(content, 'a');
    placeCaret(node, 1);
    content.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    // The browser writes the word and makes the paragraph.
    node.insertData(1, 'b');
    content.insertAdjacentHTML('beforeend', '<p><br></p>');
    placeCaret(content.lastElementChild!, 0);
    content.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'b\n' }));
    vi.runAllTimers();
    const next = content.lastElementChild!;
    expect(next.firstElementChild!.matches('.rte-track-para')).toBe(true);
    const caret = window.getSelection()!.getRangeAt(0);
    // In front of it, the next word would push the mark into the paragraph after.
    expect([caret.startContainer, caret.startOffset]).toEqual([next, 1]);
  });

  it('adds no empty suggestion when the browser splits one on Enter', () => {
    vi.useFakeTimers();
    const { content } = editor(`<p>a${INS('Bob', 'b')}</p>`);
    content.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    (content.querySelector('.rte-track-insert')!.firstChild as Text).insertData(1, 'c');
    content.insertAdjacentHTML('beforeend', `<p>${INS('Bob', '<br>')}</p>`);
    placeCaret(content.lastElementChild!.firstChild!, 0);
    content.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'c\n' }));
    vi.runAllTimers();
    expect(content.querySelectorAll('.rte-track-insert')).toHaveLength(1);
    expect(content.lastElementChild!.lastElementChild!.localName).toBe('br');
  });

  it('keeps suggestions editable on request, and goes on inside them', () => {
    vi.useFakeTimers();
    const { content, run } = editor('<p>a</p>', { author: 'Bob', editableSuggestions: true });
    compose(content, text(content, 'a'), 1, 1, ' one');
    vi.runAllTimers();
    const marker = content.querySelector('.rte-track-insert')!;
    expect(marker.hasAttribute('contenteditable')).toBe(false);
    compose(content, marker.firstChild as Text, 4, 4, ' two');
    vi.runAllTimers();
    compose(content, marker.firstChild as Text, 5, 8, 'too');
    vi.runAllTimers();
    // The same element: moving the text makes the keyboard start over.
    expect(content.querySelector('.rte-track-insert')).toBe(marker);
    expect(marker.textContent).toBe(' one too');
    expect(content.querySelectorAll('[data-track-change]')).toHaveLength(1);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>a</p>');
  });

  it('backspaces on through deleted text without copying it', () => {
    vi.useFakeTimers();
    const { content } = editor('<p>One two</p>', { author: 'Bob', editableSuggestions: true });
    const deleted = () => content.innerHTML.replace(/ (class|data-[\w-]+)="[^"]*"/g, '');
    compose(content, text(content, 'One'), 4, 7, '');
    vi.runAllTimers();
    expect(deleted()).toBe('<p>One <span>two</span></p>');
    // The caret is in front of what was deleted.
    expect(flatCaret(content)).toBe('One ');
    // A keyboard that picks the deleted word up again, shortens it, and then types in it.
    const marker = content.querySelector('.rte-track-delete')!;
    compose(content, marker.firstChild as Text, 0, 3, 'tw');
    vi.runAllTimers();
    expect(deleted()).toBe('<p>One <span>two</span></p>');
    compose(content, content.querySelector('.rte-track-delete')!.firstChild as Text, 0, 3, 'twox');
    vi.runAllTimers();
    expect(content.querySelector('.rte-track-delete')!.textContent).toBe('two');
    expect(content.querySelector('.rte-track-insert')!.textContent).toBe('x');
    expect(content.textContent).toHaveLength('One twox'.length);
  });

  it('tracks text composed in deleted text at the very start of the document', () => {
    vi.useFakeTimers();
    const { content, run } = editor('<p><span class="rte-track-delete" data-track-change="delete">Old</span> end</p>', { author: 'Bob', editableSuggestions: true });
    compose(content, text(content, 'Old'), 0, 0, 'New');
    vi.runAllTimers();
    expect(content.querySelector('.rte-track-delete')!.textContent).toBe('Old');
    expect(content.querySelector('.rte-track-insert')!.textContent).toBe('New');
    run('acceptAllTrackChanges');
    expect(content.textContent).toBe('New end');
  });

  it('tracks an autocorrect or spelling replacement', () => {
    const { content, run } = editor('<p>teh cat</p>');
    const node = text(content, 'teh');
    const range = document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, 3);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    expect(beforeinput(content, 'insertReplacementText', { data: 'the' }).defaultPrevented).toBe(true);
    expect(content.innerHTML).toBe(`<p>${DEL('Bob', 'teh')}${INS('Bob', 'the')} cat</p>`);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>teh cat</p>');
  });

  it('tracks a drop as an insertion at the drop point', () => {
    const { content } = editor('<p>start end</p>');
    withHostPaste(content);
    placeCaret(text(content, 'start'), 6);
    const data = new FakeDataTransfer();
    data.setData('text/plain', 'dropped ');
    expect(beforeinput(content, 'insertFromDrop', { dataTransfer: data }).defaultPrevented).toBe(true);
    expect(content.innerHTML).toBe(`<p>start ${INS('Bob', 'dropped ')}end</p>`);
  });

  it('tracks a drag that moves text: deleted where it was, inserted where it lands', () => {
    const { content } = editor('<p>move this here</p>');
    withHostPaste(content);
    const node = text(content, 'move');
    const range = document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, 5);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    beforeinput(content, 'deleteByDrag');
    placeCaret(text(content, 'here'), text(content, 'here').length);
    const data = new FakeDataTransfer();
    data.setData('text/plain', ' move');
    beforeinput(content, 'insertFromDrop', { dataTransfer: data });
    expect(content.innerHTML).toBe(`<p>${DEL('Bob', 'move ')}this here${INS('Bob', ' move')}</p>`);
  });
});

describe('review card for paragraph breaks and read-only documents', () => {
  it('describes an added paragraph break', () => {
    const { content } = editor(`<p>one</p><p>${PARA('split', 'Ana')}two</p>`, { author: 'Bob' }, false);
    (content.querySelector('.rte-track-para') as HTMLElement).click();
    const card = document.querySelector('.rte-track-card')!;
    expect(card.getAttribute('aria-label')).toBe('New paragraph by Ana');
    expect(card.textContent).toContain('added a paragraph break');
    (card.querySelector('.rte-track-card__button--reject') as HTMLButtonElement).click();
    expect(content.innerHTML).toBe('<p>onetwo</p>');
  });

  it('shows who changed what in a read-only document, with no buttons', () => {
    const { content } = editor(`<p>a${INS('Ana', 'b')}</p>`, { author: 'Bob' }, false);
    content.setAttribute('contenteditable', 'false');
    (content.querySelector('.rte-track-insert') as HTMLElement).click();
    const card = document.querySelector('.rte-track-card')!;
    expect(card.querySelectorAll('button')).toHaveLength(0);
    expect(card.textContent).toContain('read-only');
  });

  it('lets a reviewer withdraw their own added break', () => {
    const { content, run } = editor('<p>hello world</p>', { author: 'Rae', role: 'reviewer' });
    placeCaret(text(content, 'hello'), 6);
    beforeinput(content, 'insertParagraph');
    expect(run('rejectTrackChange', content.querySelector('.rte-track-para'))).toBe(true);
    expect(content.innerHTML).toBe('<p>hello world</p>');
  });
});

describe('finding what was inserted', () => {
  it('uses the caret to tell which of two equal characters is new', () => {
    expect(insertedSpan('aa', 'aaa', 1)).toEqual([0, 1]);
    expect(insertedSpan('aa', 'aaa', 3)).toEqual([2, 3]);
  });

  it('reports what is new even when something was also removed', () => {
    expect(insertedSpan('abc', 'aXc')).toEqual([1, 2]);
    expect(insertedSpan('abc', 'abc')).toBeNull();
  });

  it('reads paragraphs as breaks and a placeholder <br> as nothing', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p>ab</p><p><br></p><p>c<img>d</p>';
    expect(flattenContent(root).text).toBe('\nab\n\nc\uFFFCd');
  });
});
