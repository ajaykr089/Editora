import { afterEach, describe, expect, it } from 'vitest';
import { TrackChangesPlugin } from '../TrackChangesPlugin.native';
import { EDITOR_PLUGINS } from '../../../shared/editorPlugins';

const MENTION = '<span class="rte-mention" data-mention="true" data-mention-id="u1" contenteditable="false">@Priya</span>';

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
const struck = `<span del>${MENTION}</span>`;
const short = (editor: HTMLElement) => editor.innerHTML.replace(/<span class="rte-track-delete"[^>]*>/g, '<span del>');

afterEach(() => {
  document.body.innerHTML = '';
});

describe('deleting a mention with tracking on', () => {
  it('strikes it out whole with one key, from either side', () => {
    const { editor, press } = setup(`<p>Ask ${MENTION} today</p>`);
    const after = editor.querySelector('p')!.lastChild!;
    press([after, 0]);
    expect(short(editor)).toBe(`<p>Ask ${struck} today</p>`);
    const other = setup(`<p>Ask ${MENTION} today</p>`);
    other.press([other.editor.querySelector('p')!.firstChild!, 4], undefined, 'deleteContentForward');
    expect(short(other.editor)).toBe(`<p>Ask ${struck} today</p>`);
  });

  it('strikes it out whole when the selection ends inside it', () => {
    const { editor, press } = setup(`<p>Ask ${MENTION} today</p>`);
    press([editor.querySelector('p')!.firstChild!, 1], [editor.querySelector('.rte-mention')!.firstChild!, 3]);
    expect(short(editor)).toBe(`<p>A<span del>sk ${MENTION}</span> today</p>`);
  });

  it('leaves one alone that the selection only touches', () => {
    const { editor, press } = setup(`<p>Ask ${MENTION}</p><p>today</p>`);
    const name = editor.querySelector('.rte-mention')!.firstChild!;
    press([name, 6], [editor.lastElementChild!.firstChild!, 2]);
    expect(editor.firstElementChild!.innerHTML).toBe(`Ask ${MENTION}`);
    expect(editor.lastElementChild!.textContent).toBe('today');
    expect(editor.lastElementChild!.querySelector('.rte-track-delete')!.textContent).toBe('to');
    const before = setup(`<p>Ask ${MENTION}</p>`);
    before.press([before.editor.querySelector('p')!.firstChild!, 1], [before.editor.querySelector('.rte-mention')!.firstChild!, 0]);
    expect(short(before.editor)).toBe(`<p>A<span del>sk </span>${MENTION}</p>`);
  });

  it('keeps the rest of an insertion when what was typed last is taken back', () => {
    for (const kept of [MENTION, '<strong>bold</strong>']) {
      const insertion = `<span class="rte-track-insert" data-track-change="insert" data-track-author="Ana" contenteditable="false">${kept}X</span>`;
      const { editor, press } = setup(`<p>Ask ${insertion}</p>`);
      const line = editor.querySelector('p')!;
      press([line, 2]);
      expect(line.querySelector('.rte-track-insert')!.innerHTML).toBe(kept);
    }
  });

  it('takes one that was just inserted back whole', () => {
    const insertion = `<span class="rte-track-insert" data-track-change="insert" data-track-author="Ana" contenteditable="false">see ${MENTION}</span>`;
    const { editor, press } = setup(`<p>Ask ${insertion}</p>`);
    press([editor.querySelector('p')!, 2]);
    expect(editor.querySelector('.rte-track-insert')!.innerHTML).toBe('see ');
  });

  it('leaves nothing of it when that is accepted, and all of it when it is rejected', () => {
    for (const [command, left] of [['acceptAllTrackChanges', '<p>Ask  today</p>'], ['rejectAllTrackChanges', `<p>Ask ${MENTION} today</p>`]]) {
      const { editor, run, press } = setup(`<p>Ask ${MENTION} today</p>`);
      press([editor.querySelector('p')!.lastChild!, 0]);
      run(command);
      expect(editor.innerHTML).toBe(left);
      }
  });
});
