import { afterEach, describe, expect, it } from 'vitest';
import { testEditor } from '../../../shared/__tests__/testEditor';
import { TrackChangesPlugin } from '../TrackChangesPlugin.native';

const mark = (kind: string, text: string) => `<span class="rte-track-${kind}" data-track-change="${kind}" data-track-author="Ann">${text}</span>`;
const bare = (html: string) => html.replace(/ (class|data-track-(author|time|group)|contenteditable)="[^"]*"/g, '');
const DEL = (text: string) => `<span data-track-change="delete">${text}</span>`;
const INS = (text: string) => `<span data-track-change="insert">${text}</span>`;

function start(html: string, on = false) {
  const made = testEditor(html, [TrackChangesPlugin({ author: 'Bob', includeTimestamp: false, editableSuggestions: true })]);
  if (on) made.run('toggleTrackChanges');
  return made;
}

/** Text the browser puts in the text node the caret is in, as it does right behind a mark. */
function browserTypes(editor: HTMLElement, text: Text, at: number, data: string) {
  text.insertData(at, data);
  getSelection()!.collapse(text, at + data.length);
  editor.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data, bubbles: true }));
}
const textIn = (editor: HTMLElement) => editor.querySelector('[data-track-change]')!.firstChild as Text;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('writing beside a suggestion with suggesting off', () => {
  it.each(['delete', 'insert'])('is no part of the %s', (kind) => {
    const { editor } = start(`<p>One ${mark(kind, 'two')}</p>`);
    browserTypes(editor, textIn(editor), 3, 'X');
    expect(bare(editor.innerHTML)).toBe(`<p>One <span data-track-change="${kind}">two</span>X</p>`);
    expect([(getSelection()!.anchorNode as Text).data, getSelection()!.anchorOffset]).toEqual(['X', 1]);
  });

  it('divides the suggestion when it is inside it', () => {
    const { editor } = start(`<p>${mark('delete', 'two')}</p>`);
    browserTypes(editor, textIn(editor), 1, 'X');
    expect(bare(editor.innerHTML)).toBe(`<p>${DEL('t')}X${DEL('wo')}</p>`);
  });

  it('frees a line the browser went on in with the same mark', () => {
    const { editor } = start(`<p>${mark('delete', 'two')}</p><p>${mark('delete', '')}</p>`);
    const text = document.createTextNode('');
    editor.querySelectorAll('span')[1].append(text);
    browserTypes(editor, text, 0, 'X');
    expect(bare(editor.innerHTML)).toBe(`<p>${DEL('two')}</p><p>X</p>`);
  });

  it('is kept apart when a phone keyboard takes up the word before the caret', () => {
    const { editor } = start(`<p>${mark('delete', 'es')}</p>`);
    const text = textIn(editor);
    getSelection()!.collapse(text, 2);
    editor.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    text.data = 'esnew';
    getSelection()!.collapse(text, 5);
    editor.dispatchEvent(new CompositionEvent('compositionend', { data: 'esnew', bubbles: true }));
    expect(bare(editor.innerHTML)).toBe(`<p>${DEL('es')}new</p>`);
  });
});

describe('writing suggestions', () => {
  const press = (editor: HTMLElement, inputType: string, data: string | null = null) =>
    editor.dispatchEvent(new InputEvent('beforeinput', { inputType, data, bubbles: true, cancelable: true }));

  it('divides a word that was just written with Return inside it', () => {
    const { editor } = start('<p>A </p>', true);
    getSelection()!.collapse(editor.querySelector('p')!.firstChild, 2);
    for (const letter of 'one') press(editor, 'insertText', letter);
    const text = textIn(editor);
    getSelection()!.collapse(text, 2);
    press(editor, 'insertParagraph');
    expect(bare(editor.innerHTML).replace(/<span data-track-change="split"><\/span>/, '¶')).toBe(`<p>A ${INS('on')}</p><p>¶${INS('e')}</p>`);
  });

  it('keeps the mark of a new line in front of what is written there', () => {
    const { editor } = start('<p>A</p>', true);
    getSelection()!.collapse(editor.querySelector('p')!.firstChild, 1);
    press(editor, 'insertParagraph');
    getSelection()!.collapse(editor.lastChild, 0);
    press(editor, 'insertText', 'x');
    expect(bare(editor.innerHTML)).toBe(`<p>A</p><p><span data-track-change="split"></span>${INS('x')}</p>`);
  });
});
