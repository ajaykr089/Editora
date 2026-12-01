import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Plugin } from '@editora/core';
import { MarkdownShortcutsPlugin, type MarkdownShortcutsPluginOptions } from '../MarkdownShortcutsPlugin.native';

let plugins: Plugin[] = [];
let recorded: Array<{ before: string; after: string; options?: unknown }> = [];

const editor = (html = '<p></p>', host?: HTMLElement) => {
  const root = host ?? document.createElement('div');
  root.setAttribute('data-editora-editor', 'true');
  const content = document.createElement('div');
  content.className = 'rte-content';
  content.setAttribute('contenteditable', 'true');
  content.innerHTML = html;
  root.appendChild(content);
  document.body.appendChild(root);
  return content;
};

const load = (options?: MarkdownShortcutsPluginOptions, context?: unknown) => {
  const plugin = MarkdownShortcutsPlugin(options);
  plugin.init?.(context);
  plugins.push(plugin);
  return plugin;
};

/** Puts the caret at the end of the last text in `element` (or in it, when it has none). */
const caretAtEnd = (element: Element) => {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let last: Text | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) last = node as Text;
  const range = document.createRange();
  if (last) range.setStart(last, last.data.length);
  else {
    const text = document.createTextNode('');
    element.appendChild(text);
    range.setStart(text, 0);
  }
  range.collapse(true);
  getSelection()!.removeAllRanges();
  getSelection()!.addRange(range);
};

/** Types like a browser: beforeinput, then (unless a listener took the key) the character and an input event. */
const type = (content: HTMLElement, text: string) => {
  for (const char of text) {
    const event = new InputEvent('beforeinput', { inputType: 'insertText', data: char, bubbles: true, cancelable: true });
    content.dispatchEvent(event);
    if (event.defaultPrevented) continue;
    const range = getSelection()!.getRangeAt(0);
    let node = range.startContainer as Text;
    let offset = range.startOffset;
    if (node.nodeType !== 3) {
      // A caret on an empty block: the browser types into a new text node in place of the placeholder <br>.
      const element = node as unknown as Element;
      const text = document.createTextNode('');
      const placeholder = element.childNodes[offset];
      if (placeholder && placeholder.nodeName === 'BR') placeholder.replaceWith(text);
      else element.insertBefore(text, element.childNodes[offset] ?? null);
      node = text;
      offset = 0;
    }
    node.insertData(offset, char);
    const next = document.createRange();
    next.setStart(node, offset + 1);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(next);
    content.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: char, bubbles: true }));
  }
};

const press = (content: HTMLElement, inputType: 'insertParagraph' | 'deleteContentBackward') => {
  const event = new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true });
  content.dispatchEvent(event);
  return event.defaultPrevented;
};

beforeEach(() => {
  recorded = [];
  (window as any).execEditorCommand = (command: string, _editor: HTMLElement, before: string, after: string, options?: unknown) => {
    if (command === 'recordDomTransaction') recorded.push({ before, after, options });
    return true;
  };
});

afterEach(() => {
  plugins.forEach((plugin) => plugin.destroy?.());
  plugins = [];
  delete (window as any).execEditorCommand;
  document.body.innerHTML = '';
});

describe('block shortcuts', () => {
  it.each([
    ['# ', '<h1><br></h1>'],
    ['### ', '<h3><br></h3>'],
    ['- ', '<ul><li><br></li></ul>'],
    ['* ', '<ul><li><br></li></ul>'],
    ['1. ', '<ol><li><br></li></ol>'],
    ['3) ', '<ol start="3"><li><br></li></ol>'],
    ['> ', '<blockquote><p><br></p></blockquote>'],
    ['[ ] ', '<ul data-type="checklist"><li data-type="checklist-item" data-checked="false"><p><br></p></li></ul>'],
    ['[x] ', '<ul data-type="checklist"><li data-type="checklist-item" data-checked="true"><p><br></p></li></ul>'],
  ])('%j makes %s', (marker, html) => {
    load();
    const content = editor('<p></p>');
    caretAtEnd(content.querySelector('p')!);
    type(content, marker);
    expect(content.innerHTML.replace(/<br>/g, '<br>')).toBe(html.replace('<br>', '<br>'));
  });

  it('keeps the text after the caret and lets you type on in the new block', () => {
    load();
    const content = editor('<p>Title</p>');
    const text = content.querySelector('p')!.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 0);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
    type(content, '## ');
    expect(content.innerHTML).toBe('<h2>Title</h2>');
    type(content, 'My ');
    expect(content.innerHTML).toBe('<h2>My Title</h2>');
  });

  it('continues the list above', () => {
    load();
    const content = editor('<ul><li>one</li></ul><p></p>');
    caretAtEnd(content.querySelector('p')!);
    type(content, '- two');
    expect(content.innerHTML).toBe('<ul><li>one</li><li>two</li></ul>');
  });

  it('changes a heading level and leaves lists inside list items alone', () => {
    load();
    const content = editor('<h1></h1><ul><li></li></ul>');
    caretAtEnd(content.querySelector('h1')!);
    type(content, '### ');
    expect(content.querySelector('h3')).not.toBeNull();
    caretAtEnd(content.querySelector('li')!);
    type(content, '- ');
    expect(content.querySelector('li')!.textContent).toBe('- ');
  });

  it('only fires at the start of a paragraph', () => {
    load();
    const content = editor('<p>a</p>');
    caretAtEnd(content.querySelector('p')!);
    type(content, ' # ');
    expect(content.innerHTML).toBe('<p>a # </p>');
  });

  it('wraps text typed straight into the editor first', () => {
    load();
    const content = editor('');
    content.appendChild(document.createTextNode(''));
    caretAtEnd(content);
    type(content, '## Hi');
    expect(content.innerHTML).toBe('<h2>Hi</h2>');
  });

  it('makes a horizontal rule from --- and Enter', () => {
    load();
    const content = editor('<p>---</p>');
    caretAtEnd(content.querySelector('p')!);
    expect(press(content, 'insertParagraph')).toBe(true);
    expect(content.innerHTML).toBe('<hr><p><br></p>');
  });
});

describe('inline shortcuts', () => {
  it.each([
    ['**bold**', '<p>a <strong>bold</strong>\u200B</p>'],
    ['__bold__', '<p>a <strong>bold</strong>\u200B</p>'],
    ['*it*', '<p>a <em>it</em>\u200B</p>'],
    ['_it_', '<p>a <em>it</em>\u200B</p>'],
    ['`x = 1`', '<p>a <code>x = 1</code>\u200B</p>'],
    ['~~old~~', '<p>a <s>old</s>\u200B</p>'],
  ])('%s', (typed, html) => {
    load();
    const content = editor('<p>a </p>');
    caretAtEnd(content.querySelector('p')!);
    type(content, typed);
    expect(content.innerHTML).toBe(html);
  });

  it('drops the invisible caret guard once you type on or move away', () => {
    load();
    const content = editor('<p>x</p><p>y</p>');
    caretAtEnd(content.querySelector('p')!);
    type(content, ' *a*');
    expect(content.querySelector('p')!.innerHTML).toBe('x <em>a</em>\u200B');
    caretAtEnd(content.querySelectorAll('p')[1]);
    document.dispatchEvent(new Event('selectionchange'));
    expect(content.querySelector('p')!.innerHTML).toBe('x <em>a</em>');
  });

  it('Backspace later deletes a visible character, not the guard', () => {
    load();
    const content = editor('<p></p>');
    caretAtEnd(content.querySelector('p')!);
    type(content, '`ab`');
    // Not straight after the shortcut: some other change happened in between.
    (content.querySelector('code') as HTMLElement).setAttribute('data-x', '1');
    expect(press(content, 'deleteContentBackward')).toBe(false);
    expect(content.querySelector('p')!.innerHTML).toBe('<code data-x="1">ab</code>');
    expect(getSelection()!.anchorNode!.textContent).toBe('ab');
    expect(getSelection()!.anchorOffset).toBe(2);
  });

  it('types on after the formatted text, not inside it', () => {
    load();
    const content = editor('<p></p>');
    caretAtEnd(content.querySelector('p')!);
    type(content, '**b** after');
    expect(content.innerHTML).toBe('<p><strong>b</strong> after</p>');
  });

  it('leaves snake_case, maths and spaced asterisks as typed', () => {
    load();
    const content = editor('<p></p>');
    caretAtEnd(content.querySelector('p')!);
    type(content, 'snake_case_name 2*3*4 a * b *');
    expect(content.innerHTML).toBe('<p>snake_case_name 2*3*4 a * b *</p>');
  });

  it('does nothing inside code', () => {
    load();
    const content = editor('<p><code>x</code></p>');
    caretAtEnd(content.querySelector('code')!);
    type(content, ' **y**');
    expect(content.querySelector('strong')).toBeNull();
  });
});

describe('undo', () => {
  it('records the typed text and the formatting as two steps', () => {
    load();
    const content = editor('<p>##</p>');
    caretAtEnd(content.querySelector('p')!);
    type(content, ' ');
    expect(recorded).toEqual([
      { before: '<p>##</p>', after: '<p>##&nbsp;</p>', options: { inputType: 'insertText', data: ' ', selectionCollapsed: true } },
      { before: '<p>##&nbsp;</p>', after: '<h2><br></h2>', options: undefined },
    ]);
  });

  it('Backspace right after puts back what you typed', () => {
    load();
    const content = editor('<p>a</p>');
    caretAtEnd(content.querySelector('p')!);
    type(content, ' **b**');
    expect(press(content, 'deleteContentBackward')).toBe(true);
    expect(content.innerHTML).toBe('<p>a **b**</p>');
    // A second Backspace is an ordinary one.
    expect(press(content, 'deleteContentBackward')).toBe(false);
  });

  it('Backspace after a block shortcut keeps the typed space, and typing goes after it', () => {
    load();
    const content = editor('<p></p>');
    caretAtEnd(content.querySelector('p')!);
    type(content, '# ');
    expect(press(content, 'deleteContentBackward')).toBe(true);
    expect(content.innerHTML).toBe('<p>#&nbsp;</p>');
    type(content, 'Title');
    expect(content.textContent).toBe('#\u00A0Title');
  });

  it('restores on the Backspace key too (WebKit sends no beforeinput in an empty first block)', () => {
    load();
    const content = editor('<p></p>');
    caretAtEnd(content.querySelector('p')!);
    type(content, '# ');
    const key = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true });
    content.dispatchEvent(key);
    expect(key.defaultPrevented).toBe(true);
    expect(content.innerHTML).toBe('<p>#&nbsp;</p>');
    // The beforeinput the browser may still send for the same key is then an ordinary one.
    expect(press(content, 'deleteContentBackward')).toBe(false);
  });

  it('Backspace after more typing is an ordinary Backspace', () => {
    load();
    const content = editor('<p></p>');
    caretAtEnd(content.querySelector('p')!);
    type(content, '# x');
    expect(press(content, 'deleteContentBackward')).toBe(false);
  });

  it('the editor hears about each change', () => {
    load();
    const content = editor('<p></p>');
    let inputs = 0;
    content.addEventListener('input', () => { inputs += 1; });
    caretAtEnd(content.querySelector('p')!);
    type(content, '- ');
    expect(inputs).toBe(2);
  });
});

describe('options and scope', () => {
  it('turns single rules off, and typography on', () => {
    load({ rules: { bulletList: false, typography: true } });
    const content = editor('<p></p>');
    caretAtEnd(content.querySelector('p')!);
    type(content, '- a -> b (c) wait... x -- y');
    expect(content.textContent).toBe('- a → b © wait… x — y');
  });

  it('limits heading levels', () => {
    load({ headingLevels: [2, 3] });
    const content = editor('<p></p>');
    caretAtEnd(content.querySelector('p')!);
    type(content, '# ');
    expect(content.innerHTML).toBe('<p># </p>');
  });

  it('works only in the <editora-editor> that loaded it', () => {
    const withPlugin = document.createElement('editora-editor');
    const without = document.createElement('editora-editor');
    load(undefined, { editorElement: withPlugin });
    const a = editor('<p></p>', withPlugin);
    const b = editor('<p></p>', without);
    caretAtEnd(a.querySelector('p')!);
    type(a, '# ');
    caretAtEnd(b.querySelector('p')!);
    type(b, '# ');
    expect(a.innerHTML).toBe('<h1><br></h1>');
    expect(b.innerHTML).toBe('<p># </p>');
  });

  it('stops when the plugin is destroyed', () => {
    const plugin = load();
    plugin.destroy?.();
    plugins = [];
    const content = editor('<p></p>');
    caretAtEnd(content.querySelector('p')!);
    type(content, '# ');
    expect(content.innerHTML).toBe('<p># </p>');
  });

  it('leaves a read-only editor alone', () => {
    load();
    const content = editor('<p></p>');
    content.setAttribute('contenteditable', 'false');
    caretAtEnd(content.querySelector('p')!);
    type(content, '# ');
    expect(content.innerHTML).toBe('<p># </p>');
  });
});

describe('pasting Markdown', () => {
  const paste = (content: HTMLElement, text: string, html = '') => {
    const event = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: (type: string) => (type === 'text/plain' ? text : type === 'text/html' ? html : '') },
    });
    content.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const markdown = '# Plan\n\nShip **two** things:\n\n- [ ] find\n- [x] paste\n\n```js\nconst a = 1;\n```';

  it('formats plain text that is Markdown', () => {
    load();
    const content = editor('<p></p>');
    caretAtEnd(content.querySelector('p')!);
    expect(paste(content, markdown)).toBe(true);
    expect(content.innerHTML).toBe(
      '<h1>Plan</h1><p>Ship <strong>two</strong> things:</p>' +
        '<ul data-type="checklist"><li data-type="checklist-item" data-checked="false"><p>find</p></li>' +
        '<li data-type="checklist-item" data-checked="true"><p>paste</p></li></ul>' +
        '<pre><code class="language-js">const a = 1;</code></pre>',
    );
  });

  it('records the pasted text and the formatting as two undo steps', () => {
    load();
    const content = editor('<p>Intro</p><p></p>');
    caretAtEnd(content.querySelectorAll('p')[1]);
    paste(content, '## Title\n\n- one\n- two');
    expect(recorded).toHaveLength(2);
    expect(recorded[0].before).toBe('<p>Intro</p><p></p>');
    expect(recorded[0].after).toContain('## Title');
    expect(recorded[0].options).toMatchObject({ inputType: 'insertFromPaste' });
    expect(recorded[1].before).toBe(recorded[0].after);
    expect(recorded[1].after).toBe(content.innerHTML);
    expect(content.innerHTML).toBe('<p>Intro</p><h2>Title</h2><ul><li>one</li><li>two</li></ul>');
  });

  it('splits the paragraph when pasted mid-sentence', () => {
    load();
    const content = editor('<p>before after</p>');
    const text = content.querySelector('p')!.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 7);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
    paste(content, '## Heading\n\n- item');
    expect(content.innerHTML).toBe('<p>before </p><h2>Heading</h2><ul><li>item</li></ul><p>after</p>');
  });

  it('leaves text that is not clearly Markdown to the editor', () => {
    load();
    const content = editor('<p></p>');
    caretAtEnd(content.querySelector('p')!);
    expect(paste(content, 'Just a sentence - with a dash and 2*3.')).toBe(false);
    expect(paste(content, '1. only one numbered line')).toBe(false);
  });

  it('keeps formatted HTML on the clipboard, but reads past HTML that carries none (VS Code)', () => {
    load();
    const content = editor('<p></p>');
    caretAtEnd(content.querySelector('p')!);
    expect(paste(content, '# A\n\n- b', '<h1>A</h1><ul><li>b</li></ul>')).toBe(false);
    const vscode = '<meta charset="utf-8"><div style="color: #d4d4d4;font-family: Menlo"><div><span style="color: #569cd6;"># A</span></div><br><div><span>- b</span></div></div>';
    expect(paste(content, '# A\n\n- b', vscode)).toBe(true);
    expect(content.innerHTML).toBe('<h1>A</h1><ul><li>b</li></ul>');
  });

  it('pastes plain text after Cmd/Ctrl+Shift+V', () => {
    load();
    const content = editor('<p></p>');
    caretAtEnd(content.querySelector('p')!);
    content.dispatchEvent(new KeyboardEvent('keydown', { key: 'V', metaKey: true, ctrlKey: true, shiftKey: true, bubbles: true }));
    expect(paste(content, markdown)).toBe(false);
    // The next ordinary paste formats again.
    content.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', metaKey: true, ctrlKey: true, bubbles: true }));
    expect(paste(content, markdown)).toBe(true);
  });

  it('does nothing inside code, or with the rule off', () => {
    load();
    const content = editor('<pre><code>x</code></pre>');
    caretAtEnd(content.querySelector('code')!);
    expect(paste(content, markdown)).toBe(false);
    plugins.forEach((plugin) => plugin.destroy?.());
    plugins = [];
    load({ rules: { paste: false } });
    const other = editor('<p></p>');
    caretAtEnd(other.querySelector('p')!);
    expect(paste(other, markdown)).toBe(false);
  });

  it('never lets pasted Markdown add script, and keeps only safe links and images', () => {
    load();
    const content = editor('<p></p>');
    caretAtEnd(content.querySelector('p')!);
    paste(content, '# <img src=x onerror=alert(1)>\n\n- [bad](javascript:alert(1)) ![x](javascript:1) [ok](https://example.com)');
    expect(content.querySelector('[onerror]')).toBeNull();
    expect(content.querySelector('a[href^="javascript"]')).toBeNull();
    expect(content.querySelector('img')).toBeNull();
    expect(content.querySelector('a[href="https://example.com"]')).not.toBeNull();
  });
});
