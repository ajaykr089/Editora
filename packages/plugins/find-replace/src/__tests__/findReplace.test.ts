import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findInElement, replaceAllInElement } from '../search';
import { FindReplacePlugin } from '../FindReplacePlugin.native';

const content = (html: string) => {
  const root = document.createElement('div');
  root.setAttribute('data-editora-editor', 'true');
  const editable = document.createElement('div');
  editable.className = 'rte-content';
  editable.setAttribute('contenteditable', 'true');
  editable.innerHTML = html;
  root.appendChild(editable);
  document.body.appendChild(root);
  return editable;
};

const texts = (root: Element, query: string, options = {}) =>
  findInElement(root, query, options).matches.map((match) => match.range.toString());

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('findInElement', () => {
  it('matches across formatting but not across blocks', () => {
    const root = content('<p>he<b>llo</b> world</p><p>hel</p><p>lo</p>');
    expect(texts(root, 'hello')).toEqual(['hello']);
    expect(texts(root, 'world hel')).toEqual([]);
  });

  it('ignores case unless asked', () => {
    const root = content('<p>Cat cat CAT</p>');
    expect(texts(root, 'cat')).toHaveLength(3);
    expect(texts(root, 'cat', { matchCase: true })).toEqual(['cat']);
  });

  it('matches whole words, also outside ASCII', () => {
    const root = content('<p>cat concatenate cat_s café cafés</p>');
    expect(texts(root, 'cat', { wholeWord: true })).toEqual(['cat']);
    expect(texts(root, 'café', { wholeWord: true })).toEqual(['café']);
  });

  it('reads non-breaking spaces as spaces and skips zero-width characters', () => {
    const root = content('<p>two&nbsp;words and in​visible</p>');
    expect(texts(root, 'two words')).toEqual(['two words']);
    expect(findInElement(root, 'invisible').matches).toHaveLength(1);
  });

  it('treats special characters literally unless regex is on', () => {
    const root = content('<p>a.c abc (x)</p>');
    expect(texts(root, 'a.c')).toEqual(['a.c']);
    expect(texts(root, 'a.c', { regex: true })).toEqual(['a.c', 'abc']);
    expect(texts(root, '(x)')).toEqual(['(x)']);
  });

  it('reports an invalid expression instead of throwing', () => {
    const root = content('<p>text</p>');
    const result = findInElement(root, '(', { regex: true });
    expect(result.error).toBeTruthy();
    expect(result.matches).toEqual([]);
  });

  it('skips empty matches and non-editable islands', () => {
    const root = content('<p>aaa <span contenteditable="false">aaa</span> b<br>aaa</p>');
    expect(texts(root, 'x*', { regex: true })).toEqual([]);
    expect(texts(root, 'aaa')).toHaveLength(2);
  });

  it('stops at maxMatches', () => {
    const root = content(`<p>${'a '.repeat(50)}</p>`);
    const result = findInElement(root, 'a', { maxMatches: 10 });
    expect(result.matches).toHaveLength(10);
    expect(result.truncated).toBe(true);
  });
});

describe('replaceAllInElement', () => {
  it('keeps the first character\'s formatting and drops wrappers it empties', () => {
    const root = content('<p>he<b>llo</b> there</p>');
    expect(replaceAllInElement(root, 'hello', 'bye')).toBe(1);
    expect(root.innerHTML).toBe('<p>bye there</p>');
  });

  it('keeps formatting when the match is inside one element', () => {
    const root = content('<p><b>old</b> and <i>old</i></p>');
    expect(replaceAllInElement(root, 'old', 'new')).toBe(2);
    expect(root.innerHTML).toBe('<p><b>new</b> and <i>new</i></p>');
  });

  it('inserts a plain replacement as written, $ included', () => {
    const root = content('<p>price</p>');
    replaceAllInElement(root, 'price', '$& $1 $$');
    expect(root.textContent).toBe('$& $1 $$');
  });

  it('expands groups in a regular expression replacement, with the match\'s context', () => {
    const root = content('<p>2024-01-31 and 1999-12-01</p>');
    replaceAllInElement(root, '(\\d{4})-(\\d{2})-(\\d{2})', '$3/$2/$1', { regex: true });
    expect(root.textContent).toBe('31/01/2024 and 01/12/1999');

    const lookbehind = content('<p>USD5 EUR5</p>');
    replaceAllInElement(lookbehind, '(?<=USD)5', '7', { regex: true });
    expect(lookbehind.textContent).toBe('USD7 EUR5');
  });

  it('can replace with a longer text that contains the query', () => {
    const root = content('<p>cat cat</p>');
    expect(replaceAllInElement(root, 'cat', 'cats')).toBe(2);
    expect(root.textContent).toBe('cats cats');
  });

  it('can delete matches', () => {
    const root = content('<p>a <b>x</b> b</p>');
    replaceAllInElement(root, 'x', '');
    expect(root.innerHTML).toBe('<p>a  b</p>');
  });

  it('works on an element that is not on the page', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p>he<b>llo</b> 2024-01-31</p><p>name <span contenteditable="false">name</span></p>';
    expect(replaceAllInElement(root, 'hello', 'bye')).toBe(1);
    expect(replaceAllInElement(root, '(\\d{4})-(\\d{2})-(\\d{2})', '$3/$2/$1', { regex: true })).toBe(1);
    expect(replaceAllInElement(root, 'name', 'N')).toBe(1);
    expect(root.innerHTML).toBe('<p>bye 31/01/2024</p><p>N <span contenteditable="false">name</span></p>');
  });

  it('never writes into non-editable islands', () => {
    const root = content('<p>name <span contenteditable="false">name</span></p>');
    replaceAllInElement(root, 'name', 'N');
    expect(root.innerHTML).toBe('<p>N <span contenteditable="false">name</span></p>');
  });
});

describe('FindReplacePlugin', () => {
  let editable: HTMLElement;
  let recorded: Array<[string, string]>;

  beforeEach(() => {
    vi.useFakeTimers();
    editable = content('<p>one two one</p><p>One more</p>');
    recorded = [];
    (window as any).execEditorCommand = (command: string, _editor: HTMLElement, before: string, after: string) => {
      if (command === 'recordDomTransaction') recorded.push([before, after]);
      return true;
    };
  });

  afterEach(() => {
    delete (window as any).execEditorCommand;
  });

  const setup = () => {
    const plugin = FindReplacePlugin();
    const context = { contentElement: editable, editorElement: editable.parentElement };
    const panel = () => editable.parentElement!.querySelector('.rte-find-replace') as HTMLElement;
    const inputs = () => panel().querySelectorAll('input');
    const status = () => panel().querySelector('.rte-find-replace__status')!.textContent;
    const type = (value: string) => {
      const input = inputs()[0];
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      vi.advanceTimersByTime(100);
    };
    const key = (target: HTMLElement, init: KeyboardEventInit) =>
      target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
    return { plugin, context, panel, inputs, status, type, key };
  };

  it('opens from the toolbar command and counts matches as you type', () => {
    const { plugin, context, panel, status, type } = setup();
    expect(plugin.commands!.toggleFindReplace(context)).toBe(true);
    expect(panel().hidden).toBe(false);
    expect(panel().getAttribute('role')).toBe('search');
    type('one');
    expect(status()).toBe('1 of 3');
    expect(panel().querySelector('[role="status"]')!.textContent).toBe('1 of 3');
  });

  it('moves between matches with Enter and Shift+Enter, wrapping around', () => {
    const { plugin, context, inputs, status, type, key } = setup();
    plugin.commands!.openFindReplace(context);
    type('one');
    key(inputs()[0], { key: 'Enter' });
    expect(status()).toBe('2 of 3');
    key(inputs()[0], { key: 'Enter', shiftKey: true });
    key(inputs()[0], { key: 'Enter', shiftKey: true });
    expect(status()).toBe('3 of 3');
  });

  it('without the highlight API (Firefox before 140), draws the matches in a layer and leaves the focus and the selection alone', () => {
    // jsdom has no CSS highlights, so this is the fallback. Firefox moves the focus into the text when its
    // selection is set: the fallback used to select the current match, and the next Enter in Find replaced it.
    const addRange = Selection.prototype.addRange;
    const selectionSpy = vi.spyOn(Selection.prototype, 'addRange').mockImplementation(function (this: Selection, range: Range) {
      addRange.call(this, range);
      if (editable.contains(range.startContainer)) editable.focus();
    });
    const rect = (left: number, top: number, width: number, height: number) =>
      ({ left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
    const contentSpy = vi.spyOn(editable, 'getBoundingClientRect').mockReturnValue(rect(0, 0, 400, 300));
    const proto = Range.prototype as any;
    const hadRects = 'getClientRects' in proto;
    const original = proto.getClientRects;
    proto.getClientRects = function (this: Range) {
      return [rect(10 + this.startOffset * 8, 10, 24, 16)];
    };
    try {
      const { plugin, context, inputs, status, type, key } = setup();
      plugin.commands!.openFindReplace(context);
      const find = inputs()[0];
      type('one');
      expect(status()).toBe('1 of 3');
      const marks = () => Array.from(editable.parentElement!.querySelectorAll<HTMLElement>('.rte-find-replace__marks .rte-find-replace__mark'));
      expect(marks()).toHaveLength(3);
      expect(marks().filter((mark) => mark.getAttribute('data-current') === 'true')).toHaveLength(1);
      expect(marks()[0].style.left).toBe('10px');
      expect(editable.parentElement!.querySelector('.rte-find-replace__marks')!.getAttribute('aria-hidden')).toBe('true');
      expect(selectionSpy).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(find);

      key(find, { key: 'Enter' });
      expect(status()).toBe('2 of 3');
      expect(marks()[1].getAttribute('data-current')).toBe('true');
      expect(document.activeElement).toBe(find);
      expect(editable.innerHTML).toBe('<p>one two one</p><p>One more</p>');

      key(find, { key: 'Escape' });
      expect(marks()).toHaveLength(0);
      expect(window.getSelection()!.toString()).toBe('one'); // closing still selects the current match
    } finally {
      selectionSpy.mockRestore();
      contentSpy.mockRestore();
      if (hadRects) proto.getClientRects = original;
      else delete proto.getClientRects;
    }
  });

  it('moves on when Enter comes before the search has run', () => {
    const { plugin, context, inputs, status, key } = setup();
    plugin.commands!.openFindReplace(context);
    const input = inputs()[0];
    input.value = 'one';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    key(input, { key: 'Enter' });
    expect(status()).toBe('2 of 3');
    vi.advanceTimersByTime(100);
    expect(status()).toBe('2 of 3');
  });

  it('replaces one match and moves on, as one undo step each', () => {
    const { plugin, context, inputs, status, type, key } = setup();
    const onInput = vi.fn();
    editable.addEventListener('input', onInput);
    plugin.commands!.openFindReplace(context);
    type('one');
    inputs()[1].value = '1';
    key(inputs()[1], { key: 'Enter' });
    expect(editable.innerHTML).toBe('<p>1 two one</p><p>One more</p>');
    expect(status()).toBe('1 of 2');
    expect(recorded).toHaveLength(1);
    expect(onInput).toHaveBeenCalledTimes(1);
  });

  it('replaces a match of what was just typed, even before the search has run', () => {
    const { plugin, context, inputs, type, key } = setup();
    plugin.commands!.openFindReplace(context);
    type('one');
    const [findInput, replaceInput] = Array.from(inputs());
    findInput.value = 'two';
    findInput.dispatchEvent(new Event('input', { bubbles: true }));
    replaceInput.value = '2';
    key(replaceInput, { key: 'Enter' });
    expect(editable.textContent).toBe('one 2 oneOne more');
  });

  it('replaces all with Mod+Enter and says how many', () => {
    const { plugin, context, inputs, status, type, key } = setup();
    plugin.commands!.openFindReplace(context);
    type('one');
    inputs()[1].value = '1';
    const mod = navigator.platform.toUpperCase().includes('MAC') ? { metaKey: true } : { ctrlKey: true };
    key(inputs()[1], { key: 'Enter', ...mod });
    expect(editable.textContent).toBe('1 two 11 more');
    expect(status()).toBe('Replaced 3 matches');
    expect(recorded).toHaveLength(1);
  });

  it('honours match case and whole words', () => {
    const { plugin, context, panel, status, type } = setup();
    plugin.commands!.openFindReplace(context);
    type('one');
    const [matchCase] = panel().querySelectorAll<HTMLButtonElement>('.rte-find-replace__toggle');
    matchCase.click();
    expect(matchCase.getAttribute('aria-pressed')).toBe('true');
    expect(status()).toBe('1 of 2');
  });

  it('marks an invalid regular expression', () => {
    const { plugin, context, inputs, status, type } = setup();
    plugin.commands!.openFindReplace({ regex: true }, context);
    type('[');
    expect(status()).toBe('Not a valid regular expression');
    expect(inputs()[0].getAttribute('aria-invalid')).toBe('true');
  });

  it('starts with the selected text and closes with Escape, selecting the current match', () => {
    const { plugin, context, panel, inputs, key } = setup();
    const range = document.createRange();
    const text = editable.querySelector('p')!.firstChild!;
    range.setStart(text, 4);
    range.setEnd(text, 7);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);

    plugin.commands!.openFindReplace(context);
    expect(inputs()[0].value).toBe('two');
    key(inputs()[0], { key: 'Escape' });
    expect(panel().hidden).toBe(true);
    expect(window.getSelection()!.toString()).toBe('two');
  });

  it('runs a headless replace all from the command', () => {
    const { plugin, context } = setup();
    expect(plugin.commands!.replaceAllMatches({ find: 'one', replace: 'uno', wholeWord: true }, context)).toBe(true);
    expect(editable.textContent).toBe('uno two unouno more');
    expect(recorded).toHaveLength(1);
  });

  it('only finds in a read-only editor', () => {
    editable.setAttribute('contenteditable', 'false');
    const { plugin, context, inputs } = setup();
    plugin.commands!.openFindReplace(context);
    expect((inputs()[1].closest('.rte-find-replace__row') as HTMLElement).hidden).toBe(true);
    expect(plugin.commands!.replaceAllMatches({ find: 'one', replace: 'x' }, context)).toBe(false);
    expect(editable.textContent).toBe('one two oneOne more');
  });

  it('takes Mod+F, and F3 only while the panel is open', () => {
    const { plugin, context, panel } = setup();
    const keymap = plugin.keymap as Record<string, (event: KeyboardEvent, context: unknown) => unknown>;
    expect(keymap['F3'](new KeyboardEvent('keydown'), context)).toBe(false);
    expect(keymap['Mod-f'](new KeyboardEvent('keydown'), context)).toBe(true);
    expect(panel().hidden).toBe(false);
    expect(keymap['F3'](new KeyboardEvent('keydown'), context)).toBe(true);
  });

  it('keeps one panel per editor when two plugin instances reach it', () => {
    const { plugin, context } = setup();
    const other = FindReplacePlugin();
    (plugin.keymap as any)['Mod-f'](new KeyboardEvent('keydown'), context);
    other.commands!.toggleFindReplace(context);
    expect(editable.parentElement!.querySelectorAll('.rte-find-replace')).toHaveLength(1);
    expect((editable.parentElement!.querySelector('.rte-find-replace') as HTMLElement).hidden).toBe(true);
  });

  it('leaves Mod+F to the browser when asked', () => {
    const plugin = FindReplacePlugin({ captureBrowserFind: false });
    expect(plugin.keymap!['Mod-f']).toBeUndefined();
  });

  it('follows edits made while it is open', () => {
    const { plugin, context, status, type } = setup();
    plugin.commands!.openFindReplace(context);
    type('one');
    editable.querySelector('p')!.append(' one');
    vi.advanceTimersByTime(200);
    return Promise.resolve().then(() => {
      vi.advanceTimersByTime(200);
      expect(status()).toMatch(/of 4$/);
    });
  });

  it('takes labels for other languages', () => {
    const plugin = FindReplacePlugin({ labels: { find: 'Suchen', noResults: 'Keine Treffer' } });
    plugin.commands!.openFindReplace({ contentElement: editable });
    const panel = editable.parentElement!.querySelector('.rte-find-replace')!;
    const input = panel.querySelector('input')!;
    expect(input.getAttribute('aria-label')).toBe('Suchen');
    input.value = 'zzz';
    input.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(100);
    expect(panel.querySelector('.rte-find-replace__status')!.textContent).toBe('Keine Treffer');
  });
});

describe('FindReplacePlugin panel position', () => {
  // jsdom has no layout: give the editor a rect, the window a height, and make the panel report where its styles put it.
  const PANEL_HEIGHT = 80;
  const WINDOW_HEIGHT = 800;
  let view = { top: 100, bottom: 1100 };

  const rect = (top: number, bottom: number, left = 0, right = 800) =>
    ({ top, bottom, left, right, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

  const open = (editorHeight: number) => {
    const editable = content('<p>one two one</p>');
    view = { top: 100, bottom: 100 + editorHeight };
    const elementRect = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this === editable) return rect(view.top, view.bottom);
      if (this.classList.contains('rte-find-replace')) {
        const top = parseFloat(this.style.top) || 0;
        const left = parseFloat(this.style.left) || 0;
        return rect(top, top + PANEL_HEIGHT, left, left + 300);
      }
      return elementRect.call(this);
    });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('rte-find-replace') ? PANEL_HEIGHT : 0;
    });
    const plugin = FindReplacePlugin();
    const context = { contentElement: editable, editorElement: editable.parentElement };
    plugin.commands!.openFindReplace(context);
    const panel = editable.parentElement!.querySelector('.rte-find-replace') as HTMLElement;
    const input = panel.querySelector('input')!;
    input.value = 'two';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(100);
    /** Scrolls the page so the editor's top is at `top`, and returns the panel's top. */
    const scrollTo = (top: number) => {
      view = { top, bottom: top + editorHeight };
      window.dispatchEvent(new Event('scroll'));
      return parseFloat(panel.style.top);
    };
    return { panel, scrollTo };
  };

  let matchRect: DOMRect | null = null;
  const rangeRect = Object.getOwnPropertyDescriptor(Range.prototype, 'getBoundingClientRect');

  beforeEach(() => {
    matchRect = null;
    vi.useFakeTimers();
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(WINDOW_HEIGHT);
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: () => matchRect ?? rect(0, 0, 0, 0),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (rangeRect) Object.defineProperty(Range.prototype, 'getBoundingClientRect', rangeRect);
    else delete (Range.prototype as any).getBoundingClientRect;
  });

  it('sits at the top of a visible editor, and sticks to the top of the window while the editor is partly scrolled', () => {
    const { panel, scrollTo } = open(1000);
    expect(panel.getAttribute('data-dock')).toBe('top');
    expect(scrollTo(100)).toBe(108);
    expect(scrollTo(-500)).toBe(8);
  });

  it('leaves with the editor once it scrolls out above the window', () => {
    const { scrollTo } = open(1000);
    // Editor bottom at 50: no room left for the panel inside it, so it moves up with the editor's bottom.
    expect(scrollTo(-950)).toBe(50 - PANEL_HEIGHT - 8);
    expect(scrollTo(-1200)).toBeLessThan(-PANEL_HEIGHT);
  });

  it('stays with the editor when it is below the window', () => {
    const { scrollTo } = open(1000);
    expect(scrollTo(900)).toBe(908);
    expect(scrollTo(2000)).toBe(2008);
  });

  it('docked at the bottom, sticks to the bottom of the window and leaves with the editor in both directions', () => {
    // The first match sits under the top-docked panel, so the panel moves to the bottom.
    matchRect = rect(110, 125);
    const { panel, scrollTo } = open(1000);
    expect(panel.getAttribute('data-dock')).toBe('bottom');
    expect(scrollTo(100)).toBe(WINDOW_HEIGHT - PANEL_HEIGHT - 8);
    expect(scrollTo(-500)).toBe(500 - PANEL_HEIGHT - 8);
    expect(scrollTo(-1200)).toBeLessThan(-PANEL_HEIGHT);
    expect(scrollTo(750)).toBe(758);
    expect(scrollTo(2000)).toBe(2008);
  });

  it('keeps a short editor\'s panel on screen, and off screen with it', () => {
    const { scrollTo } = open(60);
    expect(scrollTo(100)).toBe(100 + 60 - PANEL_HEIGHT - 8);
    expect(scrollTo(0)).toBe(8);
    expect(scrollTo(-500)).toBeLessThan(-PANEL_HEIGHT);
    expect(scrollTo(1500)).toBeGreaterThan(WINDOW_HEIGHT);
  });

  it('moves to the other end of a short editor when the match is under it, and leaves with the editor from there', () => {
    // Top dock covers 72-152 and the match at 101-106; the bottom dock (108-188) does not.
    matchRect = rect(101, 106);
    const { panel, scrollTo } = open(60);
    expect(panel.getAttribute('data-dock')).toBe('bottom');
    expect(scrollTo(100)).toBe(108);
    expect(scrollTo(-500)).toBeLessThan(-PANEL_HEIGHT);
    expect(scrollTo(1500)).toBeGreaterThan(WINDOW_HEIGHT);
  });
});
