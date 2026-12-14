import { afterEach, describe, expect, it, vi } from 'vitest';
import { findInElement, replaceAllInElement, withCaseOf } from '../search';
import { FindReplacePlugin } from '../FindReplacePlugin.native';

// Replacements used to bypass track changes: with tracking on, Replace all rewrote the text and left no trace to
// accept or reject.
const content = (html: string, tracking?: { author?: string; timestamps?: boolean }) => {
  const root = document.createElement('div');
  root.setAttribute('data-editora-editor', 'true');
  const editable = document.createElement('div');
  editable.className = 'rte-content';
  editable.setAttribute('contenteditable', 'true');
  if (tracking) {
    editable.setAttribute('data-track-changes', 'true');
    if (tracking.author) editable.setAttribute('data-track-author', tracking.author);
    if (tracking.timestamps === false) editable.setAttribute('data-track-timestamps', 'false');
  }
  editable.innerHTML = html;
  root.appendChild(editable);
  document.body.appendChild(root);
  return editable;
};

const INS = (author: string, text: string) =>
  `<span class="rte-track-insert" data-track-change="insert" contenteditable="false" data-track-author="${author}">${text}</span>`;
const DEL = (author: string, html: string) =>
  `<span class="rte-track-delete" data-track-change="delete" contenteditable="false" data-track-author="${author}">${html}</span>`;

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('replacing while changes are tracked', () => {
  it('records each replacement as a deletion and an insertion, by the tracking author', () => {
    const root = content('<p>one two one</p>', { author: 'Ana', timestamps: false });
    expect(replaceAllInElement(root, 'one', 'uno')).toBe(2);
    expect(root.innerHTML).toBe(`<p>${DEL('Ana', 'one')}${INS('Ana', 'uno')} two ${DEL('Ana', 'one')}${INS('Ana', 'uno')}</p>`);
  });

  it('stamps the time unless the tracker leaves it off', () => {
    const root = content('<p>one</p>', { author: 'Ana' });
    replaceAllInElement(root, 'one', 'uno');
    const time = root.querySelector('.rte-track-insert')!.getAttribute('data-track-time');
    expect(time).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  it('keeps the formatting of the replaced text inside the deletion, and puts the new text where it was', () => {
    const root = content('<p>he<b>llo</b> world</p>', { author: 'Ana', timestamps: false });
    replaceAllInElement(root, 'hello', 'hi');
    expect(root.innerHTML).toBe(`<p>${DEL('Ana', 'he<b>llo</b>')}${INS('Ana', 'hi')} world</p>`);
    const inBold = content('<p>say <b>hello</b>!</p>', { author: 'Ana', timestamps: false });
    replaceAllInElement(inBold, 'hello', 'hi');
    expect(inBold.innerHTML).toBe(`<p>say <b>${DEL('Ana', 'hello')}${INS('Ana', 'hi')}</b>!</p>`);
  });

  it('records a deletion alone when the replacement is empty', () => {
    const root = content('<p>a b a</p>', { author: 'Ana', timestamps: false });
    replaceAllInElement(root, 'b', '');
    expect(root.innerHTML).toBe(`<p>a ${DEL('Ana', 'b')} a</p>`);
  });

  it('finds text in pending insertions but not in deletions, and edits a pending insertion in place', () => {
    const root = content(`<p>${DEL('Bo', 'cat')} ${INS('Bo', 'cat food')}</p>`, { author: 'Ana', timestamps: false });
    expect(findInElement(root, 'cat').matches.map((match) => match.range.toString())).toEqual(['cat']);
    replaceAllInElement(root, 'cat', 'dog');
    expect(root.innerHTML).toBe(`<p>${DEL('Bo', 'cat')} ${INS('Bo', 'dog food')}</p>`);
  });

  it('replaces as before when tracking is off', () => {
    const root = content('<p>one two</p>');
    replaceAllInElement(root, 'one', 'uno');
    expect(root.innerHTML).toBe('<p>uno two</p>');
  });

  it('is one undo step from the panel, with markers in it', () => {
    vi.useFakeTimers();
    const editable = content('<p>one two one</p>', { author: 'Ana', timestamps: false });
    const recorded: Array<[string, string]> = [];
    (window as any).execEditorCommand = (command: string, _editor: HTMLElement, before: string, after: string) => {
      if (command === 'recordDomTransaction') recorded.push([before, after]);
      return true;
    };
    const plugin = FindReplacePlugin();
    const context = { contentElement: editable, editorElement: editable.parentElement };
    expect(plugin.commands!.replaceAllMatches({ find: 'one', replace: 'uno' }, context)).toBe(true);
    expect(recorded).toHaveLength(1);
    expect(recorded[0][1]).toContain('data-track-change="delete"');
    delete (window as any).execEditorCommand;
  });
});

describe('preserve case', () => {
  it('gives the replacement the case of the match', () => {
    expect(withCaseOf('cat', 'Dog')).toBe('dog');
    expect(withCaseOf('Cat', 'dog')).toBe('Dog');
    expect(withCaseOf('CAT', 'dog')).toBe('DOG');
    expect(withCaseOf('cAt', 'dog')).toBe('dog');
    expect(withCaseOf('İstanbul', 'ankara')).toBe('Ankara');
    expect(withCaseOf('猫', 'dog')).toBe('dog');
    expect(withCaseOf('A', 'dog')).toBe('Dog');
  });

  it('applies to replace all, plain and regular expression', () => {
    const root = content('<p>Cat cat CAT</p>');
    replaceAllInElement(root, 'cat', 'dog', { preserveCase: true });
    expect(root.textContent).toBe('Dog dog DOG');
    const other = content('<p>Cats and CATS</p>');
    replaceAllInElement(other, '(c)ats', '$1ows', { regex: true, preserveCase: true });
    expect(other.textContent).toBe('Cows and COWS');
  });

  it('has a toggle in the replace field of the panel', () => {
    vi.useFakeTimers();
    const editable = content('<p>Cat cat</p>');
    (window as any).execEditorCommand = () => true;
    const plugin = FindReplacePlugin();
    const context = { contentElement: editable, editorElement: editable.parentElement };
    plugin.commands!.openFindReplace({ find: 'cat', replace: 'dog' }, context);
    vi.advanceTimersByTime(100);
    const panel = editable.parentElement!.querySelector('.rte-find-replace') as HTMLElement;
    const toggle = panel.querySelectorAll('.rte-find-replace__row')[1].querySelector('.rte-find-replace__toggle') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-label')).toBe('Preserve case');
    toggle.click();
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    plugin.commands!.replaceAllMatches(context);
    expect(editable.textContent).toBe('Dog dog');
    delete (window as any).execEditorCommand;
  });
});

describe('with the track-changes plugin', () => {
  const setup = async () => {
    const { TrackChangesPlugin } = await import('../../../track-changes/src/TrackChangesPlugin.native');
    (window as any).execEditorCommand = () => true;
    const editable = content('<p>The cat sat. The <b>cat</b> ran.</p>');
    const context = { contentElement: editable, editorElement: editable.parentElement };
    const tracker = TrackChangesPlugin({ author: 'Ana', includeTimestamp: false });
    const finder = FindReplacePlugin();
    expect(tracker.commands!.toggleTrackChanges(undefined, context)).toBe(true);
    return { editable, context, tracker, finder };
  };

  afterEach(() => {
    delete (window as any).execEditorCommand;
  });

  it('tells other plugins who is tracking, and stops when tracking stops', async () => {
    const { editable, context, tracker } = await setup();
    expect(editable.getAttribute('data-track-changes')).toBe('true');
    expect(editable.getAttribute('data-track-author')).toBe('Ana');
    expect(editable.getAttribute('data-track-timestamps')).toBe('false');
    tracker.commands!.toggleTrackChanges(undefined, context);
    expect(editable.hasAttribute('data-track-author')).toBe(false);
  });

  it('accepts a replace all into the new text, and rejects it back to the old', async () => {
    const { editable, context, tracker, finder } = await setup();
    finder.commands!.replaceAllMatches({ find: 'cat', replace: 'dog' }, context);
    expect(editable.querySelectorAll('[data-track-change]')).toHaveLength(4);
    const tracked = editable.innerHTML;

    tracker.commands!.acceptAllTrackChanges(undefined, context);
    expect(editable.innerHTML).toBe('<p>The dog sat. The <b>dog</b> ran.</p>');

    editable.innerHTML = tracked;
    tracker.commands!.rejectAllTrackChanges(undefined, context);
    expect(editable.innerHTML).toBe('<p>The cat sat. The <b>cat</b> ran.</p>');
  });
});
