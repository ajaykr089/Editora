import { afterEach, describe, expect, it, vi } from 'vitest';
import { TrackChangesPlugin } from '../../../track-changes/src';
import { HistoryPlugin } from '../../../history/src';
import { testEditor } from '../../../shared/__tests__/testEditor';
import { tableOfContents, TocPlugin, type TocPluginOptions } from '..';

const DOC = '<p>Intro text</p><h1>One</h1><p>a</p><h2>One, a?</h2><h3>Deep</h3><h1>Two</h1><h4>Hidden</h4><p>end</p>';
const open = (html = DOC, options?: TocPluginOptions) => testEditor(html, [HistoryPlugin(), TocPlugin(options)]);
const toc = (editor: Element) => editor.querySelector<HTMLElement>('.rte-toc')!;
/** The list as text: "One(One, a?(Deep)) Two". */
const outline = (list: Element | null): string =>
  Array.from(list?.children ?? [], (item) => `${item.querySelector('a')!.textContent}${item.children[1] ? `(${outline(item.children[1])})` : ''}`).join(' ');
const outlineOf = (editor: Element) => outline(toc(editor).querySelector('ul, ol'));
const input = (editor: Element) => editor.dispatchEvent(new Event('input', { bubbles: true }));
const press = (editor: Element, key: string) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  editor.dispatchEvent(event);
  return event.defaultPrevented;
};

afterEach(() => document.body.replaceChildren());

describe('the list', () => {
  it('links to the headings, nested by level', () => {
    const { editor, run, select } = open();
    select('Intro', true);
    expect(run('insertToc')).toBe(true);
    expect(editor.firstElementChild).toBe(toc(editor));
    expect(outlineOf(editor)).toBe('One(One, a?(Deep)) Two');
    for (const link of toc(editor).querySelectorAll('a')) expect(editor.querySelector(`h1${link.getAttribute('href')}, h2${link.getAttribute('href')}, h3${link.getAttribute('href')}`)!.textContent).toBe(link.textContent);
    expect(editor.querySelector('h4')!.id).toBe('');
    expect(toc(editor).getAttribute('aria-label')).toBe('Contents');
  });

  it('copes with levels that are skipped or go up past the first', () => {
    const { editor, run } = open('<h3>c</h3><h1>a</h1><h3>b</h3><h2>d</h2>');
    run('insertToc');
    expect(outlineOf(editor)).toBe('c a(b d)');
  });

  it('goes after the line the cursor is in, and in place of an empty one', () => {
    const middle = open();
    middle.select('text', true);
    middle.run('insertToc');
    expect(toc(middle.editor).previousElementSibling!.textContent).toBe('Intro text');
    const empty = open('<h1>One</h1><p>mark</p>');
    empty.select('mark');
    const line = empty.editor.lastElementChild!;
    line.innerHTML = '<br>';
    getSelection()!.collapse(line, 0);
    empty.run('insertToc');
    expect(Array.from(empty.editor.children, (child) => child.className || child.tagName)).toEqual(['H1', 'rte-toc', 'P']);
  });

  it('says what it is for in a document without headings', () => {
    const { editor, run } = open('<p>text</p>');
    run('insertToc');
    expect(toc(editor).getAttribute('data-toc-empty')).toContain('headings');
    expect(toc(editor).textContent).toBe('Contents');
    editor.insertAdjacentHTML('beforeend', '<h1>First</h1>');
    input(editor);
    expect(outlineOf(editor)).toBe('First');
    expect(toc(editor).hasAttribute('data-toc-empty')).toBe(false);
  });

  it('takes its title, depth and numbers from the options', () => {
    const { editor, run } = open(DOC, { title: 'Inhalt', depth: 4, numbered: true, idPrefix: 'doc-' });
    run('insertToc');
    expect(toc(editor).querySelector('ol a')!.getAttribute('href')).toBe('#doc-one');
    expect(outlineOf(editor)).toBe('One(One, a?(Deep)) Two(Hidden)');
    expect(run('insertToc', { depth: 1, title: '' })).toBe(true);
    expect(outlineOf(editor)).toBe('One Two');
    expect(toc(editor).querySelector('.rte-toc-title')).toBeNull();
    expect(toc(editor).getAttribute('aria-label')).toBe('Table of contents');
    expect(editor.querySelectorAll('.rte-toc')).toHaveLength(1);
  });
});

describe('keeping up with the headings', () => {
  it('changes with them, in the same undo step', () => {
    const { editor, run } = open();
    run('insertToc');
    const recorded = vi.fn();
    editor.addEventListener('input', () => recorded(editor.innerHTML));
    const heading = editor.querySelector('h2')!;
    heading.textContent = 'Renamed';
    input(editor);
    expect(outlineOf(editor)).toBe('One(Renamed(Deep)) Two');
    // The host's own listener already sees the new entry.
    expect(recorded.mock.calls[0][0]).toContain('>Renamed</a>');
    expect(heading.id).toBe('one-a');
  });

  it('does not touch the document when nothing in it changed', async () => {
    const { editor, run } = open();
    run('insertToc');
    const changes: MutationRecord[] = [];
    const observer = new MutationObserver((records) => changes.push(...records));
    observer.observe(editor, { subtree: true, childList: true, attributes: true, characterData: true });
    input(editor);
    await Promise.resolve();
    expect(changes).toEqual([]);
  });

  it('is one undo step to add and to remove', () => {
    const { editor, run } = open();
    const before = editor.innerHTML;
    run('insertToc');
    const added = editor.innerHTML;
    run('removeToc');
    expect(toc(editor)).toBeNull();
    run('undo');
    expect(editor.innerHTML).toBe(added);
    run('undo');
    expect(editor.innerHTML).toBe(before);
  });

  it('leaves the lists of an editor without the plugin alone', () => {
    const { editor, run } = open();
    run('insertToc');
    const other = testEditor(editor.innerHTML, []);
    other.editor.querySelector('h1')!.textContent = 'Changed';
    input(other.editor);
    expect(outlineOf(other.editor)).toBe('One(One, a?(Deep)) Two');
  });
});

describe('the ids of headings', () => {
  const ids = (html: string) => {
    const root = document.createElement('div');
    root.innerHTML = html;
    return { list: tableOfContents(root).map(({ id }) => id), root };
  };

  it('keeps the ones there are, and never gives one twice', () => {
    expect(ids('<h1 id="kept">A</h1><h1>B</h1><h1>B</h1><p id="c">x</p><h1>C</h1><h1>?!</h1>').list).toEqual(['kept', 'b', 'b-1', 'c-1', 'section']);
    expect(ids('<h1>B</h1><h1 id="b">Later</h1>').list).toEqual(['b-1', 'b']);
  });

  it('names a pasted copy anew, and frees an empty line that kept the id', () => {
    expect(ids('<h1 id="a">A</h1><h1 id="a">A</h1>').list).toEqual(['a', 'a-1']);
    const { list, root } = ids('<h1 id="a"><br></h1><h1 id="a">A</h1>');
    expect(list).toEqual(['a']);
    expect(root.firstElementChild!.id).toBe('');
  });

  it('works in other scripts', () => {
    expect(ids('<h1>Über uns</h1><h1>हिन्दी में</h1>').list).toEqual(['über-uns', 'हिन्दी-में']);
  });

  it('leaves out deleted text on show and footnote numbers', () => {
    const { root } = ids('<h1>New<span class="rte-track-delete" data-track-change="delete"> old</span><sup class="rte-footnote-ref">1</sup></h1>');
    expect(tableOfContents(root)[0].text).toBe('New');
  });
});

describe('keys and clicks', () => {
  const caretAt = (node: Node, offset = 0) => getSelection()!.collapse(node, offset);

  it('selects the list on the first Backspace after it, and removes it on the second', () => {
    const { editor, run, select } = open();
    select('Intro', true);
    run('insertToc');
    caretAt(toc(editor).nextElementSibling!.firstChild!);
    expect(press(editor, 'Backspace')).toBe(true);
    expect(toc(editor)).not.toBeNull();
    expect(press(editor, 'Backspace')).toBe(true);
    expect(toc(editor)).toBeNull();
    expect(editor.firstElementChild!.textContent).toBe('Intro text');
  });

  it('leaves Backspace inside a line, and Delete before other blocks, to the browser', () => {
    const { editor, run, select } = open();
    select('Intro', true);
    run('insertToc');
    caretAt(toc(editor).nextElementSibling!.firstChild!, 3);
    expect(press(editor, 'Backspace')).toBe(false);
    expect(press(editor, 'Delete')).toBe(false);
  });

  it('gives a line above a list that opens the document', () => {
    const { editor, run, select } = open();
    select('Intro', true);
    run('insertToc');
    getSelection()!.removeAllRanges();
    const range = document.createRange();
    range.selectNode(toc(editor));
    getSelection()!.addRange(range);
    expect(press(editor, 'ArrowUp')).toBe(true);
    expect(editor.firstElementChild!.outerHTML).toBe('<p><br></p>');
  });

  it('goes to a heading without changing the address of the page', () => {
    const { editor, run } = open();
    run('insertToc');
    const link = Array.from(toc(editor).querySelectorAll('a')).find((item) => item.textContent === 'Two')!;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(location.hash).toBe('');
    expect(getSelection()!.anchorNode).toBe(editor.querySelectorAll('h1')[1]);
  });

  it('opens its settings from the button when there is a list already', () => {
    const { editor, run } = open();
    run('insertToc');
    run('insertToc');
    const dialog = document.querySelector<HTMLElement>('.rte-toc-dialog')!;
    dialog.querySelector('input')!.value = 'In this <b>guide</b>';
    dialog.querySelector('select')!.value = '1';
    dialog.querySelector<HTMLInputElement>('[type="checkbox"]')!.checked = true;
    dialog.querySelector<HTMLButtonElement>('.primary')!.click();
    expect(document.querySelector('.rte-toc-dialog')).toBeNull();
    expect(toc(editor).querySelector('.rte-toc-title')!.textContent).toBe('In this <b>guide</b>');
    expect(toc(editor).querySelector('.rte-toc-title b')).toBeNull();
    expect(outlineOf(editor)).toBe('One Two');
    expect(toc(editor).querySelector('ol')).not.toBeNull();
  });

  it('does nothing in a read-only editor but follow links', () => {
    const { editor, run } = open();
    run('insertToc');
    editor.setAttribute('contenteditable', 'false');
    expect(run('removeToc')).toBe(false);
    expect(run('insertToc')).toBe(false);
    editor.querySelector('h1')!.textContent = 'x';
    input(editor);
    expect(outlineOf(editor)).toContain('One(');
  });
});

describe('the clipboard and larger edits', () => {
  const selectList = (editor: Element) => {
    const range = document.createRange();
    range.selectNode(toc(editor));
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
  };
  const clipboard = (editor: Element, type: string, data: Record<string, string> = {}) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, { clipboardData: { setData: (kind: string, value: string) => (data[kind] = value), getData: (kind: string) => data[kind] ?? '' } });
    editor.dispatchEvent(event);
    return { data, handled: event.defaultPrevented };
  };

  it('cuts a selected list, and pastes it as a list with the same settings', () => {
    const { editor, run, select } = open();
    run('insertToc', { title: 'Mine', depth: 1, numbered: true });
    selectList(editor);
    const { data } = clipboard(editor, 'cut');
    expect(toc(editor)).toBeNull();
    expect(data['text/plain']).toBe('Mine\nOne\nTwo');
    select('end', true);
    data['text/html'] = `<meta charset="utf-8">${data['text/html']}`;
    expect(clipboard(editor, 'paste', data).handled).toBe(true);
    expect(toc(editor).nextElementSibling!.textContent).toBe('end');
    expect(toc(editor).querySelector('ol')).not.toBeNull();
    expect(outlineOf(editor)).toBe('One Two');
    // A second one, or a page that has one among other things, is ordinary pasted text.
    expect(clipboard(editor, 'paste', data).handled).toBe(false);
  });

  it('leaves copying text to the browser', () => {
    const { editor, run, select } = open();
    run('insertToc');
    select('Intro');
    expect(clipboard(editor, 'copy').handled).toBe(false);
  });

  it('goes when everything is deleted, and stays when only part is', () => {
    const { editor, run, select } = open();
    select('Intro', true);
    run('insertToc');
    const erase = (from: Node, to: Node) => {
      const range = document.createRange();
      range.setStart(from, 0);
      range.setEndAfter(to);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(range);
      editor.dispatchEvent(new Event('beforeinput', { bubbles: true }));
      range.deleteContents();
      input(editor);
    };
    erase(editor.querySelector('h1')!.firstChild!, editor.querySelector('h2')!);
    expect(toc(editor)).not.toBeNull();
    erase(toc(editor).nextElementSibling!.firstChild!, editor.lastElementChild!);
    expect(toc(editor)).toBeNull();
  });

  it('is one suggestion while changes are tracked, and following a heading is none', () => {
    const { editor, run, select } = testEditor(DOC, [HistoryPlugin(), TrackChangesPlugin(), TocPlugin()]);
    run('toggleTrackChanges');
    select('Intro', true);
    run('insertToc');
    expect(Array.from(editor.querySelectorAll('[data-track-change]'))).toEqual([toc(editor)]);
    run('rejectAllTrackChanges');
    expect(toc(editor)).toBeNull();
    run('toggleTrackChanges');
    run('insertToc');
    run('toggleTrackChanges');
    const before = editor.innerHTML;
    editor.querySelector('h1')!.innerHTML = '<b>One</b> more';
    input(editor);
    (window as any).execEditorCommand('recordDomTransaction', editor, before);
    expect(outlineOf(editor)).toContain('more(');
    expect(toc(editor).closest('[data-track-change]')).toBeNull();
    expect(toc(editor).querySelector('[data-track-change]')).toBeNull();
  });
});
