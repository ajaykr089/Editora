import { afterEach, describe, expect, it } from 'vitest';
import { TrackChangesPlugin } from '../TrackChangesPlugin.native';
import { EDITOR_PLUGINS } from '../../../shared/editorPlugins';

function setup(html: string) {
  const plugin = TrackChangesPlugin({ author: 'Ana', includeTimestamp: false });
  const root = document.createElement('div');
  root.setAttribute('data-editora-editor', 'true');
  (root as any)[EDITOR_PLUGINS] = [plugin];
  root.innerHTML = `<div class="rte-content" contenteditable="true">${html}</div>`;
  document.body.append(root);
  const editor = root.firstElementChild as HTMLElement;
  const run = (command: string) => (plugin.commands as any)[command](undefined, { contentElement: editor });
  run('toggleTrackChanges');
  const press = (from: [Node, number], to = from, inputType = 'deleteContentBackward') => {
    window.getSelection()!.setBaseAndExtent(from[0], from[1], to[0], to[1]);
    editor.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType }));
  };
  return { editor, run, press };
}
const struck = (editor: HTMLElement) => editor.querySelector('.rte-track-delete')!.textContent;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('deleting one character with tracking on', () => {
  const characters = { emoji: '😀', family: '👨‍👩‍👧', 'skin tone': '👍🏽', flag: '🇮🇳', heart: '❤️', keycap: '1️⃣', 'rare letter': '𠮷', letter: 'b' };
  for (const [name, character] of Object.entries(characters)) {
    it(`takes the whole of it: ${name}`, () => {
      for (const inBold of [false, true]) {
        const html = inBold ? `<p>a <strong>${character}</strong> z</p>` : `<p>a ${character} z</p>`;
        for (const forward of [false, true]) {
          const { editor, press, run } = setup(html);
          const line = editor.firstElementChild!;
          const place: [Node, number] = inBold
            ? forward ? [line.firstChild!, 2] : [line.lastChild!, 0]
            : [line.firstChild!, forward ? 2 : 2 + character.length];
          press(place, undefined, forward ? 'deleteContentForward' : 'deleteContentBackward');
          expect(struck(editor)).toBe(character);
          run('rejectAllTrackChanges');
          expect(editor.innerHTML).toBe(html);
        }
      }
    });
  }

  it('takes an accent or a vowel sign off its letter with Backspace, and both with Delete', () => {
    for (const [word, mark] of [['e\u0301', '\u0301'], ['कि', 'ि']]) {
      const back = setup(`<p>${word}</p>`);
      back.press([back.editor.firstElementChild!.firstChild!, word.length]);
      expect(struck(back.editor)).toBe(mark);
      const forward = setup(`<p>${word}</p>`);
      forward.press([forward.editor.firstElementChild!.firstChild!, 0], undefined, 'deleteContentForward');
      expect(struck(forward.editor)).toBe(word);
    }
  });
});
