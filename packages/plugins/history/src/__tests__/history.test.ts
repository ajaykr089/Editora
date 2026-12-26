import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordDomTransaction, undoDom, redoDom } from '../HistoryPlugin.native';

let editor: HTMLElement;

const pause = (ms: number) => vi.setSystemTime(Date.now() + ms);

/** What the host does for one keystroke: change the DOM, then report the change with its input type and data. */
const keystroke = (inputType: string, apply: (text: Text) => void, data: string | null = null, selectionCollapsed?: boolean) => {
  const text = editor.querySelector('p')!.firstChild as Text;
  const before = editor.innerHTML;
  apply(text);
  recordDomTransaction(editor, before, editor.innerHTML, { inputType, data, selectionCollapsed });
};
const typeChars = (chars: string) => {
  for (const ch of chars) keystroke('insertText', (text) => { text.data += ch; }, ch);
};
const backspace = (count = 1) => {
  for (let i = 0; i < count; i++) keystroke('deleteContentBackward', (text) => { text.data = text.data.slice(0, -1); });
};
const content = () => editor.textContent;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
  document.body.innerHTML = '<div class="rte-editor"><div class="rte-content" contenteditable="true"><p>Start</p></div></div>';
  editor = document.querySelector('.rte-content') as HTMLElement;
});

afterEach(() => {
  // Leave nothing for the next test to undo.
  while (undoDom(editor)) { /* empty the stack */ }
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('history: a composed word reported again when it is finished', () => {
  const letters = (word: string, wait: number) => {
    for (let end = 1; end <= word.length; end++) {
      keystroke('insertCompositionText', (text) => { text.data = text.data.slice(0, text.data.length - (end - 1)) + word.slice(0, end); }, word.slice(0, end), end === 1);
      pause(wait);
    }
  };
  // Track changes: the word becomes a suggestion, and is one change from before its first letter.
  const finish = (before: string, word: string) => {
    editor.innerHTML = before.replace('</p>', `<span>${word}</span></p>`);
    recordDomTransaction(editor, before, editor.innerHTML, { composed: true });
  };

  it.each([50, 1500])('is one step, with %i ms between its letters', (wait) => {
    typeChars('! ');
    const before = editor.innerHTML;
    letters('milk', wait);
    finish(before, 'milk');
    expect(content()).toBe('Start! milk');
    undoDom(editor);
    expect(editor.innerHTML).toBe(before);
    undoDom(editor);
    expect(content()).toBe('Start');
    redoDom(editor);
    redoDom(editor);
    expect(editor.innerHTML).toBe(before.replace('</p>', '<span>milk</span></p>'));
  });

  it('is one step without track changes too, and so is a word composed over a selection', () => {
    const before = editor.innerHTML;
    letters('one', 50);
    expect(content()).toBe('Startone');
    undoDom(editor);
    expect(editor.innerHTML).toBe(before);
    keystroke('insertCompositionText', (text) => { text.data = 'n'; }, 'n', false);
    keystroke('insertCompositionText', (text) => { text.data = 'ne'; }, 'ne', false);
    keystroke('insertCompositionText', (text) => { text.data = 'new'; }, 'new', false);
    undoDom(editor);
    expect(editor.innerHTML).toBe(before);
  });

  it('takes away no step that is not from typing, and none without a match', () => {
    const start = editor.innerHTML;
    recordDomTransaction(editor, start, (editor.innerHTML = '<p>Bold</p>'));
    finish(start, 'x');
    undoDom(editor);
    undoDom(editor);
    expect(editor.innerHTML).toBe(start);
    typeChars('ab');
    recordDomTransaction(editor, '<p>other</p>', (editor.innerHTML = '<p>otherx</p>'), { composed: true });
    undoDom(editor);
    undoDom(editor);
    expect(editor.innerHTML).toBe(start);
  });
});

describe('history: text composed with an input method', () => {
  const compose = (values: string[], selected = false) => {
    const start = (editor.querySelector('p')!.firstChild as Text).data.length;
    values.forEach((value, index) => {
      const text = editor.querySelector('p')!.firstChild as Text;
      const before = editor.innerHTML;
      text.data = text.data.slice(0, selected ? 0 : start) + value;
      recordDomTransaction(editor, before, editor.innerHTML, { inputType: 'insertCompositionText', data: value, selectionCollapsed: index === 0 && !selected });
      pause(1500);
    });
  };

  it('is taken back with one undo, however long the user took to choose', () => {
    compose(['n', 'ni', 'ni h', 'ni hao', '你好']);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    expect(content()).toBe('Start你好');
    undoDom(editor);
    expect(content()).toBe('Start');
    redoDom(editor);
    expect(content()).toBe('Start你好');
  });

  it('is a step of its own when it takes the place of selected text', () => {
    typeChars('abc');
    compose(['に', '日'], true);
    expect(content()).toBe('日');
    undoDom(editor);
    expect(content()).toBe('Startabc');
  });

  it('typing after a pause is the next step', () => {
    compose(['に', '日本']);
    typeChars('x');
    undoDom(editor);
    expect(content()).toBe('Start日本');
  });
});

describe('history: typing is grouped', () => {
  it('takes back a run of letters with one undo', () => {
    typeChars(' abc');
    expect(content()).toBe('Start abc');
    // " " ends nothing yet (it is the first key of the run) but joins the run it starts: " " | "abc"
    undoDom(editor);
    expect(content()).toBe('Start ');
    undoDom(editor);
    expect(content()).toBe('Start');
  });

  it('takes back one word at a time, the word keeping its trailing space', () => {
    typeChars('hello world again');
    expect(content()).toBe('Starthello world again');
    undoDom(editor);
    expect(content()).toBe('Starthello world ');
    undoDom(editor);
    expect(content()).toBe('Starthello ');
    undoDom(editor);
    expect(content()).toBe('Start');
  });

  it('starts a new step after a pause', () => {
    typeChars('abc');
    pause(1500);
    typeChars('def');
    undoDom(editor);
    expect(content()).toBe('Startabc');
    undoDom(editor);
    expect(content()).toBe('Start');
  });

  it('does not join keystrokes less than a second apart, however long the run is', () => {
    for (let i = 0; i < 30; i++) {
      typeChars('xxxx');
      pause(900);
    }
    // 27 seconds of typing without a long pause: a step is capped at 8 seconds, so it is not a single undo...
    let steps = 0;
    while (undoDom(editor)) steps++;
    expect(steps).toBeGreaterThanOrEqual(3);
    // ...and not one step per letter (120 letters) either.
    expect(steps).toBeLessThanOrEqual(5);
  });

  it('keeps more than one hundred typed letters undoable as a few steps', () => {
    typeChars('a'.repeat(250));
    let steps = 0;
    while (undoDom(editor)) steps++;
    expect(steps).toBe(1);
    expect(content()).toBe('Start');
  });

  it('starts a new step when the pointer is pressed in the editor', () => {
    typeChars('abc');
    editor.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    typeChars('def');
    undoDom(editor);
    expect(content()).toBe('Startabc');
  });

  it('starts a new step when a caret key is pressed', () => {
    typeChars('abc');
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    typeChars('def');
    undoDom(editor);
    expect(content()).toBe('Startabc');
  });

  it('starts a new step when Tab moves the caret, as it does between table cells', () => {
    typeChars('abc');
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    typeChars('def');
    undoDom(editor);
    expect(content()).toBe('Startabc');
  });

  it('makes typing over a selection a step of its own, not part of the typing before it', () => {
    typeChars('abc');
    const text = editor.querySelector('p')!.firstChild as Text;
    // "abc" was selected and a letter typed over it: the browser reports insertText, the host says a selection was there.
    const before = editor.innerHTML;
    text.data = 'StartZ';
    recordDomTransaction(editor, before, editor.innerHTML, { inputType: 'insertText', data: 'Z', selectionCollapsed: false });
    undoDom(editor);
    expect(content()).toBe('Startabc');
    undoDom(editor);
    expect(content()).toBe('Start');
  });

  it('does not let the next typing join a step that replaced a selection either', () => {
    typeChars('abc');
    const text = editor.querySelector('p')!.firstChild as Text;
    const before = editor.innerHTML;
    text.data = 'StartZ';
    recordDomTransaction(editor, before, editor.innerHTML, { inputType: 'insertText', data: 'Z', selectionCollapsed: false });
    typeChars('yz');
    undoDom(editor);
    expect(content()).toBe('StartZ');
  });

  it('makes deleting a selection a step of its own, not part of the backspaces before it', () => {
    backspace(2);
    expect(content()).toBe('Sta');
    const text = editor.querySelector('p')!.firstChild as Text;
    const before = editor.innerHTML;
    text.data = '';
    recordDomTransaction(editor, before, editor.innerHTML, { inputType: 'deleteContentBackward', selectionCollapsed: false });
    undoDom(editor);
    expect(content()).toBe('Sta');
    undoDom(editor);
    expect(content()).toBe('Start');
  });

  it('treats a keystroke as plain when the host does not say anything about a selection', () => {
    typeChars('abc');
    const text = editor.querySelector('p')!.firstChild as Text;
    const before = editor.innerHTML;
    text.data += 'd';
    recordDomTransaction(editor, before, editor.innerHTML, { inputType: 'insertText', data: 'd' });
    undoDom(editor);
    expect(content()).toBe('Start');
  });

  it('still groups a space that the browser typed as a no-break space and a word that follows it', () => {
    typeChars('ab');
    const text = editor.querySelector('p')!.firstChild as Text;
    let before = editor.innerHTML;
    text.data = 'Startab\u00a0';
    recordDomTransaction(editor, before, editor.innerHTML, { inputType: 'insertText', data: ' ', selectionCollapsed: true });
    // The next letter turns that no-break space back into a normal one, shrinking the HTML: still a plain keystroke.
    before = editor.innerHTML;
    text.data = 'Startab c';
    recordDomTransaction(editor, before, editor.innerHTML, { inputType: 'insertText', data: 'c', selectionCollapsed: true });
    typeChars('d');
    undoDom(editor);
    expect(content()).toBe('Startab\u00a0');
    undoDom(editor);
    expect(content()).toBe('Start');
  });

  it('does not close a step for a key that does not move the caret', () => {
    typeChars('abc');
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    typeChars('def');
    undoDom(editor);
    expect(content()).toBe('Start');
  });

  it('keeps typing and deleting as separate steps', () => {
    typeChars('abcd');
    backspace(2);
    expect(content()).toBe('Startab');
    undoDom(editor);
    expect(content()).toBe('Startabcd');
    undoDom(editor);
    expect(content()).toBe('Start');
  });

  it('groups consecutive deletes', () => {
    backspace(3);
    expect(content()).toBe('St');
    undoDom(editor);
    expect(content()).toBe('Start');
  });

  it('never merges a change that is not typing and ends the run before it', () => {
    typeChars('abc');
    const before = editor.innerHTML;
    editor.querySelector('p')!.innerHTML = '<strong>Startabc</strong>';
    recordDomTransaction(editor, before, editor.innerHTML);
    const strongBefore = editor.innerHTML;
    (editor.querySelector('strong')!.firstChild as Text).data += 'd';
    recordDomTransaction(editor, strongBefore, editor.innerHTML, { inputType: 'insertText', data: 'd' });
    undoDom(editor);
    expect(editor.innerHTML).toBe('<p><strong>Startabc</strong></p>');
    undoDom(editor);
    expect(editor.innerHTML).toBe('<p>Startabc</p>');
    undoDom(editor);
    expect(content()).toBe('Start');
  });

  it('does not merge keystrokes when something else changed the content in between', () => {
    typeChars('abc');
    editor.querySelector('p')!.firstChild!.textContent = 'Startabc and a change made elsewhere';
    typeChars('d');
    undoDom(editor);
    expect(content()).toBe('Startabc and a change made elsewhere');
  });

  it('starts a fresh step for typing after an undo instead of growing the one before', () => {
    typeChars('one');
    pause(1500);
    typeChars('two');
    undoDom(editor);
    expect(content()).toBe('Startone');
    typeChars('X');
    undoDom(editor);
    expect(content()).toBe('Startone');
    undoDom(editor);
    expect(content()).toBe('Start');
  });

  it('redoes a whole run and drops the redo stack on new typing', () => {
    typeChars('abc');
    undoDom(editor);
    expect(content()).toBe('Start');
    redoDom(editor);
    expect(content()).toBe('Startabc');
    undoDom(editor);
    typeChars('Z');
    expect(redoDom(editor)).toBe(false);
    expect(content()).toBe('StartZ');
  });

  it('still ignores an identical transaction recorded twice', () => {
    const before = editor.innerHTML;
    editor.querySelector('p')!.firstChild!.textContent = 'Start!';
    expect(recordDomTransaction(editor, before, editor.innerHTML)).toBe(true);
    expect(recordDomTransaction(editor, before, editor.innerHTML)).toBe(false);
    undoDom(editor);
    expect(content()).toBe('Start');
    expect(undoDom(editor)).toBe(false);
  });
});

describe('history: the caret after undo and redo', () => {
  const caret = () => {
    const range = window.getSelection()!.getRangeAt(0);
    return { text: (range.startContainer as Text).data, offset: range.startOffset };
  };

  it('puts the caret where the typed text was, not at the start of the document', () => {
    typeChars(' abc');
    undoDom(editor);
    // Undone back to "Start " + "abc" removed: caret sits after "Start ".
    expect(caret()).toEqual({ text: 'Start ', offset: 6 });
  });

  it('puts the caret back after the text that redo restores', () => {
    typeChars('abc');
    undoDom(editor);
    redoDom(editor);
    expect(caret()).toEqual({ text: 'Startabc', offset: 8 });
  });

  it('puts the caret after the restored text when a delete is undone', () => {
    backspace(3);
    undoDom(editor);
    expect(caret()).toEqual({ text: 'Start', offset: 5 });
  });

  it('puts the caret inside the first empty block when no text is left', () => {
    const undoTo = (html: string, selector: string) => {
      const after = '<p>Typed</p>';
      editor.innerHTML = after;
      recordDomTransaction(editor, html, after);
      undoDom(editor);
      expect(editor.innerHTML).toBe(html);
      const range = window.getSelection()!.getRangeAt(0);
      expect(range.startContainer).toBe(editor.querySelector(selector));
      expect(range.startOffset).toBe(0);
    };
    undoTo('<p><br></p>', 'p');
    undoTo('<ul><li><br></li></ul>', 'li');
  });

  it('places the caret in a later paragraph', () => {
    editor.innerHTML = '<p>One</p><p>Two</p>';
    const second = editor.querySelectorAll('p')[1].firstChild as Text;
    const before = editor.innerHTML;
    second.data = 'Two plus';
    recordDomTransaction(editor, before, editor.innerHTML, { inputType: 'insertText', data: 'x' });
    undoDom(editor);
    expect(editor.innerHTML).toBe('<p>One</p><p>Two</p>');
    const range = window.getSelection()!.getRangeAt(0);
    expect(range.startContainer.textContent).toBe('Two');
    expect(range.startOffset).toBe(3);
  });

  it('keeps the caret after a trailing space that the browser turned between a no-break and a normal space', () => {
    // Chrome types a trailing space as &nbsp; and turns it into a normal space when the next word follows.
    editor.innerHTML = '<p>Start The quick&nbsp;</p>';
    const before = editor.innerHTML;
    editor.innerHTML = '<p>Start The quick brown&nbsp;</p>';
    recordDomTransaction(editor, before, editor.innerHTML, { inputType: 'insertText', data: ' ' });
    undoDom(editor);
    expect(editor.textContent).toBe('Start The quick\u00a0');
    const range = window.getSelection()!.getRangeAt(0);
    expect((range.startContainer as Text).data).toBe('Start The quick\u00a0');
    expect(range.startOffset).toBe(16);
  });

  describe('on empty lines', () => {
    /** The caret, shown as | in the content. */
    const shown = () => {
      const range = window.getSelection()!.getRangeAt(0).cloneRange();
      const mark = document.createTextNode('|');
      range.insertNode(mark);
      const html = editor.innerHTML;
      mark.remove();
      editor.normalize();
      return html;
    };
    /** Goes from one content to the next, with the caret where each has a |, and returns to the caret of the first. */
    const steps = (contents: string[], inputType?: string) => {
      let before = '';
      contents.forEach((html, index) => {
        editor.innerHTML = html;
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
          const at = node.data.indexOf('|');
          if (at < 0) continue;
          const range = document.createRange();
          node.data = node.data.replace('|', '');
          if (node.data) range.setStart(node, at);
          else {
            range.setStartBefore(node);
            node.remove();
          }
          window.getSelection()!.removeAllRanges();
          window.getSelection()!.addRange(range);
          break;
        }
        if (index) recordDomTransaction(editor, before, editor.innerHTML, { inputType });
        before = editor.innerHTML;
        pause(2000);
      });
    };
    const marker = '<span data-track-change="split" contenteditable="false"></span>';

    it.each([
      ['a word typed on the last of them', ['<p>One</p><p><br></p><p>|<br></p>', '<p>One</p><p><br></p><p>we|</p>']],
      ['Enter at the end of a line', ['<p>One|</p>', '<p>One</p><p>|<br></p>', '<p>One</p><p><br></p><p>|<br></p>']],
      ['Enter in front of a line that was empty', ['<p>One|</p><p><br></p><p>Two</p>', '<p>One</p><p>|<br></p><p><br></p><p>Two</p>']],
      ['Enter in the middle of a line', ['<p>One |two</p>', '<p>One </p><p>|two</p>']],
      ['Backspace on one of them', ['<p>One</p><p><br></p><p>|<br></p><p><br></p>', '<p>One</p><p>|<br></p><p><br></p>']],
      ['Delete on one of them', ['<p>One</p><p>|<br></p><p><br></p>', '<p>One</p><p>|<br></p>'], 'deleteContentForward'],
      ['leaving a list', ['<ul><li>One</li><li>|<br></li></ul>', '<ul><li>One</li></ul><p>|<br></p>', '<ul><li>One</li></ul><p>we|</p>']],
      ['a line break', ['<p>One|</p>', '<p>One<br>|<br></p>', '<p>One<br>we|</p>']],
      ['a line with only a ¶ marker', [`<p>One</p><p>${marker}|<br></p>`, `<p>One</p><p>${marker}we|</p>`]],
      ['a table cell', ['<table><tbody><tr><td>a</td><td>|<br></td><td>b</td></tr></tbody></table>', '<table><tbody><tr><td>a</td><td>we|</td><td>b</td></tr></tbody></table>']],
    ])('undo and redo %s', (_name, contents, inputType?: string) => {
      steps(contents, inputType);
      for (let i = contents.length - 2; i >= 0; i -= 1) {
        undoDom(editor);
        expect(shown()).toBe(contents[i]);
      }
      for (let i = 1; i < contents.length; i += 1) {
        redoDom(editor);
        expect(shown()).toBe(contents[i]);
      }
    });
  });

  it('does not take the caret away from another field that has focus', () => {
    document.body.insertAdjacentHTML('beforeend', '<input id="other">');
    const other = document.getElementById('other') as HTMLInputElement;
    other.focus();
    window.getSelection()!.removeAllRanges();
    typeChars('abc');
    undoDom(editor);
    expect(document.activeElement).toBe(other);
    expect(window.getSelection()!.rangeCount).toBe(0);
  });
});


describe('history: how much it keeps', () => {
  const change = (text: Text, to: string) => {
    const before = editor.innerHTML;
    text.data = to;
    recordDomTransaction(editor, before, editor.innerHTML);
  };

  it('keeps 200 steps of an ordinary document', () => {
    const text = editor.querySelector('p')!.firstChild as Text;
    for (let i = 1; i <= 260; i++) change(text, `Start ${i}`);
    let steps = 0;
    while (undoDom(editor)) steps++;
    expect(steps).toBe(200);
  });

  it('keeps fewer steps of a very large document, so the history does not hold hundreds of copies of it', () => {
    const filler = 'x'.repeat(500_000);
    const text = editor.querySelector('p')!.firstChild as Text;
    text.data = `Start${filler}`;
    for (let i = 1; i <= 120; i++) change(text, `Start${i}${filler}`);
    let steps = 0;
    while (undoDom(editor)) steps++;
    // About a million characters a step against a budget of forty million.
    expect(steps).toBeGreaterThanOrEqual(30);
    expect(steps).toBeLessThanOrEqual(45);
  });

  it('always keeps the latest step, however large the document is', () => {
    // jsdom needs gigabytes to parse this much, which is more than the test runner has: show only the start of it.
    const { set } = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML')!;
    const draw = vi.spyOn(Element.prototype, 'innerHTML', 'set').mockImplementation(function (this: Element, html: string) {
      set!.call(this, html.slice(0, 100));
    });
    try {
      const small = editor.innerHTML;
      recordDomTransaction(editor, small, `<p>${'y'.repeat(25_000_000)}</p>`);
      recordDomTransaction(editor, `<p>${'y'.repeat(25_000_000)}</p>`, `<p>${'z'.repeat(25_000_000)}</p>`);
      expect(undoDom(editor)).toBe(true);
      expect(content()!.startsWith('yyyy')).toBe(true);
      // The one before it had to go.
      expect(undoDom(editor)).toBe(false);
    } finally {
      draw.mockRestore();
    }
  });

  it('drops the oldest steps first', () => {
    const filler = 'x'.repeat(500_000);
    const text = editor.querySelector('p')!.firstChild as Text;
    text.data = `Start${filler}`;
    for (let i = 1; i <= 120; i++) change(text, `Start${i}${filler}`);
    let last = '';
    while (undoDom(editor)) last = content()!.slice(0, 12);
    // The earliest steps are gone: undo cannot reach the first version.
    expect(last).not.toBe('Startxxxxxxx');
  });
});

// WebKit reports a list command (beforeinput, input), so the host records it; then the list plugin tidies the
// markup and records the change again from the same starting point. That made two undo steps for one press.
describe('history: one change reported twice', () => {
  it('is one step when the second report, with the clean-up, comes right after the first', () => {
    const before = editor.innerHTML;
    editor.innerHTML = '<ul><li>Start<br></li></ul>';
    recordDomTransaction(editor, before, editor.innerHTML, { inputType: 'insertUnorderedList' });
    editor.innerHTML = '<ul><li>Start</li></ul>';
    recordDomTransaction(editor, before, editor.innerHTML);

    expect(undoDom(editor)).toBe(true);
    expect(editor.innerHTML).toBe(before);
    expect(undoDom(editor)).toBe(false);
    expect(redoDom(editor)).toBe(true);
    expect(editor.innerHTML).toBe('<ul><li>Start</li></ul>');
  });

  it('stays two steps when the second change starts from the same content later on', () => {
    const before = editor.innerHTML;
    editor.innerHTML = '<p>One</p>';
    recordDomTransaction(editor, before, editor.innerHTML);
    pause(2000);
    editor.innerHTML = '<p>Two</p>';
    recordDomTransaction(editor, before, editor.innerHTML);

    expect(undoDom(editor)).toBe(true);
    expect(undoDom(editor)).toBe(true);
    expect(undoDom(editor)).toBe(false);
  });
});
