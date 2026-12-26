import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TrackChangesPlugin } from '../TrackChangesPlugin.native';
import { recordDomTransaction, undoDom } from '../../../history/src/HistoryPlugin.native';
import { EDITOR_PLUGINS } from '../../../shared/editorPlugins';

// Changes made by commands (formatting, headings, lists, tables, inserted symbols): each command reports its change
// to the history plugin, and with tracking on the change becomes a suggestion before it is recorded.

const INS = (author: string, html: string) =>
  `<span class="rte-track-insert" data-track-change="insert" contenteditable="false" data-track-author="${author}">${html}</span>`;
const DEL = (author: string, html: string) =>
  `<span class="rte-track-delete" data-track-change="delete" contenteditable="false" data-track-author="${author}">${html}</span>`;

function editor(html: string, author = 'Bob', track = true) {
  const plugin = TrackChangesPlugin({ includeTimestamp: false, author });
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
  if (track) expect(run('toggleTrackChanges')).toBe(true);
  /** What a command does: change the content, then report it to history. */
  const command = (change: () => void) => {
    const before = content.innerHTML;
    change();
    recordDomTransaction(content, before, content.innerHTML);
  };
  return { content, run, command };
}

function text(root: Node, value: string): Text {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) if ((node as Text).data.includes(value)) return node as Text;
  throw new Error(`no "${value}"`);
}

function select(node: Text, from: number, to: number) {
  const range = document.createRange();
  range.setStart(node, from);
  range.setEnd(node, to);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
}

/** Wraps `word` (inside one text node) in `tag`. */
function wrap(root: HTMLElement, word: string, tag: string, attributes: Record<string, string> = {}) {
  const node = text(root, word);
  const start = node.data.indexOf(word);
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, start + word.length);
  const element = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
  range.surroundContents(element);
  return element;
}

const strip = (html: string) => html.replace(/ data-track-group="[^"]*"/g, '');

beforeEach(() => {
  (window as any).execEditorCommand = (command: string, ...args: any[]) =>
    command === 'recordDomTransaction' ? (recordDomTransaction as any)(...args) : false;
});

afterEach(() => {
  document.querySelectorAll('.rte-track-card').forEach((card) => card.remove());
  document.body.innerHTML = '';
  delete (window as any).execEditorCommand;
});

describe('formatting', () => {
  it('marks text made bold, keeping its earlier markup; rejecting puts it back, accepting keeps the bold', () => {
    const { content, run, command } = editor('<p>The quick fox</p>');
    command(() => wrap(content, 'quick', 'strong'));
    expect(strip(content.innerHTML)).toBe(
      '<p>The <span class="rte-track-format" data-track-change="format" data-track-author="Bob" data-track-before="quick">' +
        '<strong>quick</strong></span> fox</p>',
    );
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>The quick fox</p>');

    command(() => wrap(content, 'quick', 'strong'));
    run('acceptAllTrackChanges');
    expect(content.innerHTML).toBe('<p>The <strong>quick</strong> fox</p>');
  });

  it('keeps the selection on the formatted text, so the next command applies to it too', () => {
    const { content, command } = editor('<p>The quick fox</p>');
    select(text(content, 'quick'), 4, 9);
    command(() => {
      const range = window.getSelection()!.getRangeAt(0);
      const strong = document.createElement('strong');
      range.surroundContents(strong);
      range.selectNodeContents(strong);
      window.getSelection()!.removeAllRanges();
      window.getSelection()!.addRange(range);
    });
    expect(window.getSelection()!.toString()).toBe('quick');
  });

  it('removing bold from part of a bold run is a change whose rejection makes it bold again', () => {
    const { content, run, command } = editor('<p><strong>The quick fox</strong></p>');
    command(() => {
      content.innerHTML = '<p><strong>The </strong>quick<strong> fox</strong></p>';
    });
    const span = content.querySelector('.rte-track-format')!;
    expect(span.getAttribute('data-track-before')).toBe('<strong>quick</strong>');
    expect(span.innerHTML).toBe('quick');
    run('rejectAllTrackChanges');
    expect(content.querySelector('p')!.textContent).toBe('The quick fox');
    expect(Array.from(content.querySelectorAll('strong')).map((element) => element.textContent).join('')).toBe('The quick fox');
  });

  it('bold made and taken off again leaves no suggestion', () => {
    const { content, command } = editor('<p>The quick fox</p>');
    command(() => wrap(content, 'quick', 'strong'));
    command(() => {
      const strong = content.querySelector('strong')!;
      strong.replaceWith(...Array.from(strong.childNodes));
    });
    expect(content.innerHTML).toBe('<p>The quick fox</p>');
  });

  it('a second format over a pending one makes one change that rejects to the original', () => {
    const { content, run, command } = editor('<p>The quick fox</p>');
    command(() => wrap(content, 'quick', 'strong'));
    command(() => wrap(content, 'quick', 'em'));
    expect(content.querySelectorAll('.rte-track-format')).toHaveLength(1);
    expect(content.querySelector('.rte-track-format')!.getAttribute('data-track-before')).toBe('quick');
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>The quick fox</p>');
  });

  it('a link added is a formatting change the card names', () => {
    const { content, run, command } = editor('<p>Read the docs today</p>');
    command(() => wrap(content, 'docs', 'a', { href: 'https://example.com' }));
    const span = content.querySelector('.rte-track-format') as HTMLElement;
    expect(span.querySelector('a')!.getAttribute('href')).toBe('https://example.com');
    select(text(content, 'docs'), 0, 1);
    expect(run('nextTrackChange')).toBe(true);
    expect(document.querySelector('.rte-track-card')!.textContent).toContain('added link');
  });

  it('bold across two paragraphs is one change: deciding one part decides both', () => {
    const { content, run, command } = editor('<p>one two</p><p>three four</p>');
    command(() => {
      wrap(content, 'two', 'b');
      wrap(content, 'three', 'b');
    });
    const spans = content.querySelectorAll('.rte-track-format');
    expect(spans).toHaveLength(2);
    expect(spans[0].getAttribute('data-track-group')).toBe(spans[1].getAttribute('data-track-group'));
    select(text(content, 'two'), 1, 1);
    expect(run('rejectTrackChange')).toBe(true);
    expect(content.innerHTML).toBe('<p>one two</p><p>three four</p>');
  });

  it('rejecting formatting keeps what was typed and deleted in it since, as suggestions', () => {
    const { content, run, command } = editor('<p>The quick fox</p>');
    command(() => wrap(content, 'quick', 'strong'));
    const strong = content.querySelector('strong')!;
    // Typed after formatting: "est" inserted after "quick"; "q" deleted.
    strong.innerHTML = `${DEL('Bob', 'q')}uick${INS('Bob', 'est')}`;
    run('rejectTrackChange', undefined);
    select(text(content, 'uick'), 0, 0);
    run('rejectTrackChange');
    expect(content.querySelector('strong')).toBeNull();
    expect(content.innerHTML).toBe(`<p>The ${DEL('Bob', 'q')}uick${INS('Bob', 'est')} fox</p>`);
  });

  it('formatting typed suggestions only changes the suggestion', () => {
    const { content, command } = editor(`<p>The ${INS('Bob', 'quick')} fox</p>`);
    command(() => {
      const marker = content.querySelector('.rte-track-insert')!;
      marker.innerHTML = '<strong>quick</strong>';
    });
    expect(content.innerHTML).toBe(`<p>The ${INS('Bob', '<strong>quick</strong>')} fox</p>`);
  });

  it('a comment added on text is not a change', () => {
    const { content, command } = editor('<p>The quick fox</p>');
    command(() => wrap(content, 'quick', 'span', { class: 'rte-comment-anchor', id: 'c1' }));
    expect(content.innerHTML).toBe('<p>The <span class="rte-comment-anchor" id="c1">quick</span> fox</p>');
  });

  it('leaves a change another plugin already tracked (find and replace) as it is', () => {
    const { content, command } = editor('<p>The quick fox</p>');
    const tracked = `<p>The ${DEL('Bob', 'quick')}${INS('Bob', 'slow')} fox</p>`;
    command(() => {
      content.innerHTML = tracked;
    });
    expect(content.innerHTML).toBe(tracked);
  });

  it('is not tracked while tracking is off', () => {
    const { content, command } = editor('<p>The quick fox</p>', 'Bob', false);
    command(() => wrap(content, 'quick', 'strong'));
    expect(content.innerHTML).toBe('<p>The <strong>quick</strong> fox</p>');
  });

  it('Undo takes the tracked command back in one step', () => {
    const { content, command } = editor('<p>The quick fox</p>');
    command(() => wrap(content, 'quick', 'strong'));
    expect(undoDom(content)).toBe(true);
    expect(content.innerHTML).toBe('<p>The quick fox</p>');
  });

  it('earlier markup that came with the document cannot run script when a change is rejected', () => {
    const { content, run } = editor(
      '<p><span class="rte-track-format" data-track-change="format" data-track-group="g1" data-track-author="Eve" ' +
        'data-track-before="<img src=x onerror=alert(1)><a href=&quot;javascript:alert(2)&quot;>x</a><script>alert(3)</script>">x</span></p>',
    );
    run('rejectAllTrackChanges');
    expect(content.innerHTML).not.toMatch(/onerror|javascript:|<script/);
    expect(content.querySelector('img')).not.toBeNull();
  });
});

describe('text changed by a command', () => {
  it('a case change is the old text deleted and the new inserted', () => {
    const { content, run, command } = editor('<p>The quick fox</p>');
    command(() => {
      text(content, 'quick').data = 'The QUICK fox';
    });
    expect(content.innerHTML).toBe(`<p>The ${DEL('Bob', 'quick')}${INS('Bob', 'QUICK')} fox</p>`);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>The quick fox</p>');
  });

  it('a symbol or emoji a command inserts is an insertion', () => {
    const { content, run, command } = editor('<p>Copyright 2026</p>');
    command(() => {
      text(content, 'Copyright').data = 'Copyright © 2026';
    });
    expect(content.innerHTML).toBe(`<p>Copyright ${INS('Bob', '© ')}2026</p>`);
    run('acceptAllTrackChanges');
    expect(content.innerHTML).toBe('<p>Copyright © 2026</p>');
  });

  it('an image a command inserts in a paragraph is an insertion', () => {
    const { content, command } = editor('<p>See here</p>');
    command(() => {
      text(content, 'See').after(document.createElement('img'));
      content.querySelector('img')!.setAttribute('src', 'a.png');
    });
    expect(content.innerHTML).toBe(`<p>See here${INS('Bob', '<img src="a.png">')}</p>`);
  });

  it('a command that deletes text leaves it on show as a deletion', () => {
    const { content, run, command } = editor('<p>keep remove keep</p>');
    command(() => {
      text(content, 'remove').data = 'keep keep';
    });
    expect(content.innerHTML).toBe(`<p>keep ${DEL('Bob', 'remove ')}keep</p>`);
    run('acceptAllTrackChanges');
    expect(content.innerHTML).toBe('<p>keep keep</p>');
  });
});

describe('blocks', () => {
  it('a paragraph made a heading is a block change; rejecting makes it a paragraph again', () => {
    const { content, run, command } = editor('<p>Intro</p><p>Title</p><p>Body</p>');
    command(() => {
      const p = content.querySelectorAll('p')[1];
      const h2 = document.createElement('h2');
      h2.append(...Array.from(p.childNodes));
      p.replaceWith(h2);
    });
    const h2 = content.querySelector('h2')!;
    expect(h2.getAttribute('data-track-change')).toBe('block');
    expect(h2.getAttribute('data-track-before')).toBe('<p>Title</p>');
    expect(h2.className).toBe('rte-track-block rte-track-block--change');
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>Intro</p><p>Title</p><p>Body</p>');

    command(() => {
      const p = content.querySelectorAll('p')[1];
      const h2b = document.createElement('h2');
      h2b.append(...Array.from(p.childNodes));
      p.replaceWith(h2b);
    });
    run('acceptAllTrackChanges');
    expect(content.innerHTML).toBe('<p>Intro</p><h2>Title</h2><p>Body</p>');
  });

  it('rejecting a heading keeps what was typed in it since', () => {
    const { content, run, command } = editor('<p>Title</p>');
    command(() => {
      content.innerHTML = '<h2>Title</h2>';
    });
    content.querySelector('h2')!.insertAdjacentHTML('beforeend', INS('Bob', ' here'));
    // The caret in the heading's text: the change it is on is the heading.
    select(text(content, 'Title'), 2, 2);
    expect(run('rejectTrackChange')).toBe(true);
    expect(content.innerHTML).toBe(`<p>Title${INS('Bob', ' here')}</p>`);
  });

  it('alignment is a block change the card describes', () => {
    const { content, run, command } = editor('<p>Centered</p>');
    command(() => content.querySelector('p')!.setAttribute('style', 'text-align: center;'));
    const p = content.querySelector('p')!;
    expect(p.getAttribute('data-track-change')).toBe('block');
    run('nextTrackChange');
    expect(document.querySelector('.rte-track-card')!.textContent).toContain('Formatting of the paragraph changed');
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>Centered</p>');
  });

  it('paragraphs made a list, and back on rejecting', () => {
    const { content, run, command } = editor('<p>one</p><p>two</p><p>after</p>');
    command(() => {
      const [one, two] = Array.from(content.querySelectorAll('p'));
      const list = document.createElement('ul');
      list.innerHTML = '<li>one</li><li>two</li>';
      one.before(list);
      one.remove();
      two.remove();
    });
    const list = content.querySelector('ul')!;
    expect(list.getAttribute('data-track-change')).toBe('block');
    expect(list.getAttribute('data-track-before')).toBe('<p>one</p><p>two</p>');
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>one</p><p>two</p><p>after</p>');
  });

  it('a table row added is an inserted block; rejecting removes it', () => {
    const table = '<table><tbody><tr><td>a</td><td>b</td></tr></tbody></table>';
    const { content, run, command } = editor(table);
    command(() => content.querySelector('tbody')!.insertAdjacentHTML('beforeend', '<tr><td>c</td><td>d</td></tr>'));
    const rows = content.querySelectorAll('tr');
    expect(rows[1].className).toBe('rte-track-block rte-track-block--insert');
    expect(rows[1].getAttribute('data-track-before')).toBe('');
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe(table);
  });

  it('takes back a change of several blocks when a later one replaces the first of them', () => {
    const before = '<ul><li>one</li><li>two</li></ul><p>end</p>';
    const { content, run, command } = editor(before);
    command(() => {
      content.querySelectorAll('li')[1].remove();
      content.querySelector('ul')!.insertAdjacentHTML('afterend', '<p>two</p>');
    });
    command(() => {
      content.querySelector('ul')!.outerHTML = '<ol><li>one</li></ol>';
    });
    expect(content.textContent).toBe('onetwoend');
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe(before);
  });

  it('takes back a list that was made a checklist, and leaves ticks alone', () => {
    const before = '<ul><li>one</li><li>two</li></ul>';
    const setup = () => {
      const all = editor(before);
      all.command(() => {
        all.content.querySelector('ul')!.setAttribute('data-type', 'checklist');
        all.content.querySelectorAll('li').forEach((item) => {
          item.setAttribute('data-type', 'checklist-item');
          item.setAttribute('data-checked', 'false');
          item.innerHTML = `<p>${item.innerHTML}</p>`;
        });
      });
      return all;
    };
    const rejected = setup();
    rejected.run('rejectAllTrackChanges');
    expect(rejected.content.innerHTML).toBe(before);

    const { content, run, command } = setup();
    run('acceptAllTrackChanges');
    expect(content.querySelectorAll('ul[data-type="checklist"] > li > p')).toHaveLength(2);
    const accepted = content.innerHTML;
    command(() => content.querySelector('li')!.setAttribute('data-checked', 'true'));
    expect(content.innerHTML).toBe(accepted.replace('data-checked="false"', 'data-checked="true"'));
  });

  it('rejects a change that was made over an earlier one, and that one too', () => {
    const { content, run, command } = editor('<ul><li>one</li></ul>');
    command(() => content.querySelector('ul')!.insertAdjacentHTML('beforeend', '<li><br></li>'));
    command(() => {
      content.querySelector('li:last-child')!.remove();
      content.insertAdjacentHTML('beforeend', '<p>below</p>');
    });
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<ul><li>one</li></ul>');
  });

  it('rejects a split paragraph whole, with what was added between its halves since', () => {
    const picture = '<figure><img src="https://e.test/a.png"></figure>';
    const setup = () => {
      const all = editor('<p>One two</p><p>after</p>');
      all.command(() => {
        all.content.querySelector('p')!.outerHTML = `<p>One</p>${picture}<p> two</p>`;
      });
      all.command(() => all.content.querySelector('figure')!.insertAdjacentHTML('afterend', picture));
      return all;
    };
    const all = setup();
    all.run('rejectAllTrackChanges');
    expect(all.content.innerHTML).toBe('<p>One two</p><p>after</p>');

    // The split alone: the second picture is a suggestion of its own, still to be decided.
    const { content, run } = setup();
    run('rejectTrackChange', content.querySelector('p'));
    expect(content.textContent).toBe('One twoafter');
    expect(content.querySelectorAll('figure')).toHaveLength(1);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>One two</p><p>after</p>');

    const accepted = setup();
    accepted.run('acceptAllTrackChanges');
    expect(accepted.content.innerHTML).toBe(`<p>One</p>${picture}${picture}<p> two</p><p>after</p>`);
  });

  it('a column added to every row is one change', () => {
    const { content, run, command } = editor('<table><tbody><tr><td>a</td></tr><tr><td>b</td></tr></tbody></table>');
    command(() => content.querySelectorAll('tr').forEach((row) => row.insertAdjacentHTML('beforeend', '<td></td>')));
    const added = content.querySelectorAll('td.rte-track-block');
    expect(added).toHaveLength(2);
    expect(added[0].getAttribute('data-track-group')).toBe(added[1].getAttribute('data-track-group'));
    select(text(content, 'a'), 0, 0);
    expect(run('nextTrackChange')).toBe(true);
    expect(run('nextTrackChange')).toBe(true); // Wraps to the same, only, change.
    run('acceptTrackChange');
    expect(content.innerHTML).toBe('<table><tbody><tr><td>a</td><td></td></tr><tr><td>b</td><td></td></tr></tbody></table>');
  });

  it('a table removed stays on show, struck through, until the removal is decided', () => {
    const table = '<table><tbody><tr><td>a</td></tr></tbody></table>';
    const { content, run, command } = editor(`<p>before</p>${table}<p>after</p>`);
    command(() => content.querySelector('table')!.remove());
    const kept = content.querySelector('table')!;
    expect(kept.getAttribute('data-track-change')).toBe('block-delete');
    expect(kept.getAttribute('contenteditable')).toBe('false');
    expect(content.children[1]).toBe(kept);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe(`<p>before</p>${table}<p>after</p>`);

    command(() => content.querySelector('table')!.remove());
    run('acceptAllTrackChanges');
    expect(content.innerHTML).toBe('<p>before</p><p>after</p>');
  });

  it('a horizontal line inserted between paragraphs is an inserted block', () => {
    const { content, run, command } = editor('<p>one</p><p>two</p>');
    command(() => content.querySelector('p')!.after(document.createElement('hr')));
    expect(content.querySelector('hr')!.getAttribute('data-track-change')).toBe('block');
    run('nextTrackChange');
    expect(document.querySelector('.rte-track-card')!.textContent).toContain('Inserted horizontal line');
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>one</p><p>two</p>');
  });

  it('a heading made and changed back leaves no suggestion', () => {
    const { content, command } = editor('<p>Title</p>');
    command(() => {
      content.innerHTML = '<h2>Title</h2>';
    });
    command(() => {
      const h2 = content.querySelector('h2')!;
      const p = document.createElement('p');
      p.append(...Array.from(h2.childNodes));
      h2.replaceWith(p);
    });
    expect(content.innerHTML).toBe('<p>Title</p>');
  });

  it('a reviewer may withdraw their own block change but not accept it', () => {
    const plugin = TrackChangesPlugin({ includeTimestamp: false, author: 'Rae', role: 'reviewer' });
    const root = document.createElement('div');
    (root as any)[EDITOR_PLUGINS] = [plugin];
    root.setAttribute('data-editora-editor', 'true');
    const content = document.createElement('div');
    content.className = 'rte-content';
    content.setAttribute('contenteditable', 'true');
    content.innerHTML = '<p>Title</p>';
    root.appendChild(content);
    document.body.appendChild(root);
    const run = (command: string) => (plugin.commands as any)[command](undefined, { contentElement: content });
    run('toggleTrackChanges');
    const before = content.innerHTML;
    content.innerHTML = '<h2>Title</h2>';
    recordDomTransaction(content, before, content.innerHTML);
    expect(run('acceptAllTrackChanges')).toBe(false);
    expect(run('rejectAllTrackChanges')).toBe(true);
    expect(content.innerHTML).toBe('<p>Title</p>');
  });
});

describe('what browsers do to the markup around a formatting change', () => {
  it('leaves no empty copy of the new element when the selection starts inside it', () => {
    const { content, command } = editor('<p>hello world</p>');
    command(() => {
      wrap(content, 'hello', 'b');
      select(text(content, 'hello'), 0, 5);
    });
    expect(content.innerHTML).not.toContain('<b></b>');
    expect(content.querySelectorAll('.rte-track-format')).toHaveLength(1);
    expect(window.getSelection()!.toString()).toBe('hello');
  });

  it('removes a formatting change once the command moved its text out (Bold run again in Chromium)', () => {
    const { content, command } = editor('<p>hello world</p>');
    command(() => wrap(content, 'hello', 'b'));
    expect(content.querySelectorAll('.rte-track-format')).toHaveLength(1);
    command(() => {
      const marker = content.querySelector('.rte-track-format')!;
      const bold = marker.querySelector('b')!;
      marker.after(...Array.from(bold.childNodes));
      bold.remove();
    });
    expect(content.innerHTML).toBe('<p>hello world</p>');
  });
});

describe('rejecting a block change after the browser added a line-holding break', () => {
  it('drops the <br> WebKit puts at the end of a list item when the paragraph had none', () => {
    const { content, command, run } = editor('<p>one</p><p>two</p>');
    command(() => {
      content.innerHTML = '<ul><li>one<br></li><li>two<br></li></ul>';
    });
    expect(content.querySelector('[data-track-change="block"]')).not.toBeNull();
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>one</p><p>two</p>');
  });

  it('keeps a <br> the earlier markup had', () => {
    const { content, command, run } = editor('<p>one<br></p>');
    command(() => {
      content.innerHTML = '<h2>one<br></h2>';
    });
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>one<br></p>');
  });
});

describe('IME composition steps', () => {
  it('are not tracked as command changes (the composition is tracked as a whole when it ends)', () => {
    const { content } = editor('<p>ab</p>');
    const before = content.innerHTML;
    content.innerHTML = '<p>aにb</p>';
    recordDomTransaction(content, before, content.innerHTML, { inputType: 'insertCompositionText' });
    expect(content.innerHTML).toBe('<p>aにb</p>');
  });
});

describe('more commands', () => {
  const cardText = () => document.querySelector('.rte-track-card')!.textContent ?? '';

  it('a text colour is a formatting change the card names; Reject removes it', () => {
    const { content, run, command } = editor('<p>Red word here</p>');
    command(() => wrap(content, 'word', 'span', { style: 'color: rgb(255, 0, 0);' }));
    select(text(content, 'word'), 0, 1);
    run('nextTrackChange');
    expect(cardText()).toContain('added text color');
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>Red word here</p>');
  });

  it('clear formatting is a formatting change; Reject puts the formatting back', () => {
    const { content, run, command } = editor('<p>A <strong><em>bold</em></strong> word</p>');
    command(() => {
      const strong = content.querySelector('strong')!;
      strong.replaceWith(document.createTextNode('bold'));
    });
    expect(content.querySelector('.rte-track-format')).not.toBeNull();
    select(text(content, 'bold'), 0, 1);
    run('nextTrackChange');
    expect(cardText()).toContain('removed bold, italic');
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>A <strong><em>bold</em></strong> word</p>');
  });

  it('a paragraph made a quote, and one made a code block, are block changes', () => {
    const { content, run, command } = editor('<p>Said</p><p>x = 1</p>');
    command(() => {
      const [said, code] = Array.from(content.querySelectorAll('p'));
      const quote = document.createElement('blockquote');
      said.replaceWith(quote);
      quote.appendChild(said);
      const pre = document.createElement('pre');
      pre.textContent = code.textContent;
      code.replaceWith(pre);
    });
    expect(content.querySelectorAll('[data-track-change="block"]').length).toBeGreaterThan(0);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>Said</p><p>x = 1</p>');
    command(() => {
      const code = content.querySelectorAll('p')[1];
      const pre = document.createElement('pre');
      pre.textContent = code.textContent;
      code.replaceWith(pre);
    });
    run('acceptAllTrackChanges');
    expect(content.innerHTML).toBe('<p>Said</p><pre>x = 1</pre>');
  });

  it('puts a list back once after Return in what it was changed into', () => {
    const list = '<ul><li>one</li><li>two</li></ul>';
    const { content, run, command } = editor(`${list}<p>end</p>`);
    command(() => { content.innerHTML = '<p>one</p><p>two</p><p>end</p>'; });
    for (const [word, at] of [['one', 3], ['two', 1]] as const) {
      select(text(content, word), at, at);
      content.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertParagraph', bubbles: true, cancelable: true }));
    }
    expect(content.querySelectorAll('p')).toHaveLength(5);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe(`${list}<p>end</p>`);
  });
});
