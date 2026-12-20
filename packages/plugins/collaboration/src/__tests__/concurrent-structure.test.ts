import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { YjsDomBinding } from '../YjsDomBinding';

// Edits that change the shape of the document (new paragraphs, nested lists, links) made by two people at once, and
// what one person's caret does while another types next to it.

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function connect(a: Y.Doc, b: Y.Doc): () => void {
  const onA = (update: Uint8Array, origin: unknown) => origin !== 'relay' && Y.applyUpdate(b, update, 'relay');
  const onB = (update: Uint8Array, origin: unknown) => origin !== 'relay' && Y.applyUpdate(a, update, 'relay');
  a.on('update', onA);
  b.on('update', onB);
  return () => {
    a.off('update', onA);
    b.off('update', onB);
  };
}

function exchange(a: Y.Doc, b: Y.Doc): void {
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a, Y.encodeStateVector(b)), 'relay');
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b, Y.encodeStateVector(a)), 'relay');
}

const cleanups: Array<() => void> = [];
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  document.body.innerHTML = '';
});

const bindings = new WeakMap<HTMLElement, YjsDomBinding>();

function editor(doc: Y.Doc, html = '') {
  const root = document.createElement('div');
  root.setAttribute('contenteditable', 'true');
  root.innerHTML = html;
  document.body.appendChild(root);
  const binding = new YjsDomBinding(root, doc, doc.getXmlFragment('content'));
  bindings.set(root, binding);
  cleanups.push(() => binding.destroy());
  return root;
}

async function offlinePair(html: string) {
  const docA = new Y.Doc();
  const docB = new Y.Doc();
  const disconnect = connect(docA, docB);
  const a = editor(docA, html);
  await tick();
  const b = editor(docB);
  await tick();
  expect(b.innerHTML).toBe(a.innerHTML);
  disconnect();
  const reconnect = async () => {
    cleanups.push(connect(docA, docB));
    exchange(docA, docB);
    await tick();
  };
  return { a, b, docA, docB, reconnect };
}

function wrap(root: HTMLElement, text: string, tag: string, attrs: Record<string, string> = {}) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const at = node.data.indexOf(text);
    if (at < 0) continue;
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + text.length);
    const el = document.createElement(tag);
    Object.entries(attrs).forEach(([name, value]) => el.setAttribute(name, value));
    range.surroundContents(el);
    return el;
  }
  throw new Error(`no text "${text}"`);
}

function textNode(root: Node, text: string): Text {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    if (node.data.includes(text)) return node;
  }
  throw new Error(`no text "${text}"`);
}

const paragraphs = (root: HTMLElement) => Array.from(root.children).map((el) => el.textContent);

describe('paragraphs added or removed while someone edits another one', () => {
  it('keeps an edit to a later paragraph in that paragraph when a paragraph is added above it', async () => {
    const { a, b, reconnect } = await offlinePair('<p>one</p><p>two</p><p>three</p>');

    const added = document.createElement('p');
    added.textContent = 'new';
    a.insertBefore(added, a.children[1]);
    textNode(b, 'three').appendData('!');
    await tick();
    await reconnect();

    expect(paragraphs(a)).toEqual(['one', 'new', 'two', 'three!']);
    expect(b.innerHTML).toBe(a.innerHTML);
  });

  it('keeps an edit to a later paragraph when an earlier one is split with Enter', async () => {
    const { a, b, reconnect } = await offlinePair('<p>Hello world</p><p>second</p><p>third</p>');

    const first = a.children[0];
    const rest = document.createElement('p');
    rest.textContent = 'world';
    first.textContent = 'Hello ';
    first.after(rest);
    textNode(b, 'third').insertData(0, 'the ');
    wrap(b, 'second', 'b');
    await tick();
    await reconnect();

    expect(paragraphs(a)).toEqual(['Hello ', 'world', 'second', 'the third']);
    expect(a.innerHTML).toContain('<b>second</b>');
    expect(b.innerHTML).toBe(a.innerHTML);
  });

  it('keeps an edit to a later paragraph when an earlier one is removed', async () => {
    const { a, b, reconnect } = await offlinePair('<p>one</p><p>two</p><p>three</p><p>four</p>');

    a.children[1].remove();
    textNode(b, 'four').appendData('!');
    textNode(b, 'three').insertData(0, '3: ');
    await tick();
    await reconnect();

    expect(paragraphs(a)).toEqual(['one', '3: three', 'four!']);
    expect(b.innerHTML).toBe(a.innerHTML);
  });

  it('keeps list items apart when one person adds an item and the other edits a later one', async () => {
    const { a, b, reconnect } = await offlinePair('<ul><li>apples</li><li>pears</li><li>plums</li></ul>');

    const item = document.createElement('li');
    item.textContent = 'figs';
    a.querySelector('ul')!.insertBefore(item, a.querySelectorAll('li')[1]);
    wrap(b, 'plums', 'i');
    await tick();
    await reconnect();

    expect(Array.from(a.querySelectorAll('li')).map((li) => li.innerHTML)).toEqual(['apples', 'figs', 'pears', '<i>plums</i>']);
    expect(b.innerHTML).toBe(a.innerHTML);
  });

  it('keeps the other DOM paragraphs (and their nodes) in place when a remote paragraph is added above them', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const a = editor(docA, '<p>one</p><p>two</p><p>three</p>');
    await tick();
    const b = editor(docB);
    await tick();

    const third = b.children[2];
    const thirdText = third.firstChild;
    const added = document.createElement('p');
    added.textContent = 'zero';
    a.prepend(added);
    await tick();

    expect(paragraphs(b)).toEqual(['zero', 'one', 'two', 'three']);
    expect(b.children[3]).toBe(third);
    expect(b.children[3].firstChild).toBe(thirdText);
  });
});

describe('list items that hold a nested list', () => {
  it('merge formatting made at the same time without repeating text', async () => {
    const { a, b, reconnect } = await offlinePair('<ul><li>The fox ran.<ul><li>inner</li></ul></li></ul>');

    wrap(a, 'The', 'b');
    wrap(b, 'ran', 'i');
    await tick();
    await reconnect();

    expect(a.innerHTML).toBe('<ul><li><b>The</b> fox <i>ran</i>.<ul><li>inner</li></ul></li></ul>');
    expect(b.innerHTML).toBe(a.innerHTML);
  });

  it('keep an edit inside the nested list when someone formats the item text', async () => {
    const { a, b, reconnect } = await offlinePair('<ul><li>top<ul><li>inner</li></ul></li></ul>');

    wrap(a, 'top', 'u');
    textNode(b, 'inner').appendData(' item');
    await tick();
    await reconnect();

    expect(a.innerHTML).toBe('<ul><li><u>top</u><ul><li>inner item</li></ul></li></ul>');
    expect(b.innerHTML).toBe(a.innerHTML);
  });

  it('merge an item indented into a new nested list with formatting on the other side', async () => {
    const { a, b, reconnect } = await offlinePair('<ul><li>parent</li><li>child</li></ul>');

    // Tab: the second item moves into a nested list in the first.
    const items = a.querySelectorAll('li');
    const nested = document.createElement('ul');
    items[0].appendChild(nested);
    nested.appendChild(items[1]);
    wrap(b, 'parent', 'b');
    await tick();
    await reconnect();

    expect(b.innerHTML).toBe(a.innerHTML);
    expect(a.textContent).toBe('parentchild');
    expect(a.querySelector('b')?.textContent).toBe('parent');
  });
});

describe('links and other formatting that cannot nest', () => {
  it('never nests one link in another when two people link the same words', async () => {
    const { a, b, reconnect } = await offlinePair('<p>see the docs here</p>');

    wrap(a, 'the docs', 'a', { href: 'https://a.example/' });
    wrap(b, 'docs', 'a', { href: 'https://b.example/' });
    await tick();
    await reconnect();

    expect(b.innerHTML).toBe(a.innerHTML);
    expect(a.querySelector('a a')).toBeNull();
    expect(a.textContent).toBe('see the docs here');
  });

  it('keeps spans with different classes as separate, nested formatting', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const html = '<p><span class="hl">x <span style="color: red;">y</span></span></p>';
    editor(docA, html);
    await tick();
    const b = editor(docB);
    await tick();
    expect(b.innerHTML).toBe(html);
  });
});

describe('splitting and joining paragraphs while someone types in them', () => {
  it('keeps the text between two places changed in one go (autocorrect, replace all)', async () => {
    const { a, b, reconnect } = await offlinePair('<p>Hello world</p><p>x</p>');

    const first = a.children[0];
    const rest = document.createElement('p');
    rest.textContent = 'world';
    first.textContent = 'Hello ';
    first.after(rest);
    const text = textNode(b, 'Hello world');
    text.insertData(9, 'XX');
    text.insertData(2, 'YY');
    await tick();
    await reconnect();

    // "world" moved to a new paragraph on A, so B's "XX" typed inside it stays where the split was:
    // Yjs has no move. Nothing repeats, and B's other edit is kept.
    expect(paragraphs(a)).toEqual(['HeYYllo XX', 'world', 'x']);
    expect(b.innerHTML).toBe(a.innerHTML);
  });

  it('keeps typing in the first half of a paragraph someone splits with Enter', async () => {
    const { a, b, reconnect } = await offlinePair('<p>Hello there world</p>');

    const first = a.children[0];
    const rest = document.createElement('p');
    rest.textContent = 'world';
    first.textContent = 'Hello there ';
    first.after(rest);
    textNode(b, 'Hello there world').insertData(5, ',');
    await tick();
    await reconnect();

    expect(paragraphs(a)).toEqual(['Hello, there ', 'world']);
    expect(b.innerHTML).toBe(a.innerHTML);
  });

  it('keeps typing in either paragraph someone joins with Backspace', async () => {
    const { a, b, reconnect } = await offlinePair('<p>Hello there</p><p>world</p>');

    a.children[0].textContent = 'Hello thereworld';
    a.children[1].remove();
    textNode(b, 'Hello there').insertData(5, ',');
    await tick();
    await reconnect();

    expect(paragraphs(a)).toEqual(['Hello, thereworld']);
    expect(b.innerHTML).toBe(a.innerHTML);
  });
});

describe('the caret while someone else types in the same paragraph', () => {
  it('stays on the same character when text is inserted before it', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const a = editor(docA, '<p>The fox ran away.</p>');
    await tick();
    const b = editor(docB);
    await tick();

    const range = document.createRange();
    range.setStart(a.firstChild!.firstChild!, 12); // "The fox ran |away."
    range.collapse(true);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);

    textNode(b, 'The fox').insertData(4, 'quick ');
    await tick();

    const sel = window.getSelection()!;
    const before = document.createRange();
    before.setStart(a.firstChild!, 0);
    before.setEnd(sel.anchorNode!, sel.anchorOffset);
    expect(before.toString()).toBe('The quick fox ran ');
  });

  it('moves back when text before it is deleted', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const a = editor(docA, '<p>The quick fox ran away.</p>');
    await tick();
    const b = editor(docB);
    await tick();

    const range = document.createRange();
    range.setStart(a.firstChild!.firstChild!, 18); // "The quick fox ran |away."
    range.collapse(true);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);

    textNode(b, 'quick').deleteData(4, 6);
    await tick();

    const sel = window.getSelection()!;
    const before = document.createRange();
    before.setStart(a.firstChild!, 0);
    before.setEnd(sel.anchorNode!, sel.anchorOffset);
    expect(before.toString()).toBe('The fox ran ');
  });

  it('stays in a list item that someone else moves to another level', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const a = editor(docA, '<ul><li>parent<ul><li>child<ul><li>grandchild</li></ul></li></ul></li></ul>');
    await tick();
    const b = editor(docB);
    await tick();

    const range = document.createRange();
    range.setStart(textNode(a, 'grandchild'), 5); // "grand|child"
    range.collapse(true);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);

    // B outdents "child": it leaves "parent"'s sublist and takes "grandchild" along.
    const child = Array.from(b.querySelectorAll('li')).find((li) => li.firstChild?.textContent === 'child')!;
    const sublist = child.parentElement!;
    sublist.parentElement!.after(child);
    sublist.remove();
    await tick();

    expect(a.innerHTML).toBe('<ul><li>parent</li><li>child<ul><li>grandchild</li></ul></li></ul>');
    const sel = window.getSelection()!;
    expect(sel.anchorNode).toBe(textNode(a, 'grandchild'));
    expect(sel.anchorOffset).toBe(5);
  });
});

describe('input method composition', () => {
  it('holds remote changes to the block being composed until the composition ends, then merges both', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const a = editor(docA, '<p>one</p><p>two</p>');
    await tick();
    const b = editor(docB);
    await tick();

    const composing = a.children[0].firstChild as Text;
    const range = document.createRange();
    range.setStart(composing, 3);
    range.collapse(true);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    a.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    composing.appendData('に');
    await tick();
    textNode(b, 'one').insertData(0, '1: ');
    textNode(b, 'two').appendData('!');
    await tick();

    // The text node being composed is untouched; the rest of the document keeps syncing.
    expect(a.children[0].firstChild).toBe(composing);
    expect(composing.data).toBe('oneに');
    expect(a.children[1].textContent).toBe('two!');

    composing.appendData('ほ');
    a.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'にほ' }));
    await tick();
    await tick();

    expect(paragraphs(a)).toEqual(['1: oneにほ', 'two!']);
    expect(b.innerHTML).toBe(a.innerHTML);
  });
});

describe('two people opening an empty room at the same moment', () => {
  it('get one copy of the starting content, not two', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const a = editor(docA, '<p>Starting <b>content</b>.</p><ul><li>item</li></ul>');
    const b = editor(docB, '<p>Starting <b>content</b>.</p><ul><li>item</li></ul>');
    await tick();
    cleanups.push(connect(docA, docB));
    exchange(docA, docB);
    await tick();

    expect(a.innerHTML).toBe('<p>Starting <b>content</b>.</p><ul><li>item</li></ul>');
    expect(b.innerHTML).toBe(a.innerHTML);
  });

  it('can still type at once right after seeding', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const a = editor(docA, '<p>Start</p>');
    const b = editor(docB, '<p>Start</p>');
    await tick();
    textNode(a, 'Start').appendData(' A');
    textNode(b, 'Start').insertData(0, 'B ');
    await tick();
    cleanups.push(connect(docA, docB));
    exchange(docA, docB);
    await tick();

    expect(a.innerHTML).toBe('<p>B Start A</p>');
    expect(b.innerHTML).toBe(a.innerHTML);
  });

  it('does not let undo remove the starting content', async () => {
    const doc = new Y.Doc();
    const root = editor(doc, '<p>Start</p>');
    await tick();
    // The plugin's undo manager tracks the binding's own changes.
    const undo = new Y.UndoManager(doc.getXmlFragment('content'), { trackedOrigins: new Set([bindings.get(root)]) });
    textNode(root, 'Start').appendData('ed');
    await tick();
    undo.undo();
    await tick();
    undo.undo();
    await tick();
    expect(root.innerHTML).toBe('<p>Start</p>');
  });
});

describe('changing what kind of block a paragraph is', () => {
  function retag(el: Element, tag: string): Element {
    const next = document.createElement(tag);
    while (el.firstChild) next.appendChild(el.firstChild);
    el.replaceWith(next);
    return next;
  }

  it('keeps text typed into a paragraph while someone turns it into a heading', async () => {
    const { a, b, reconnect } = await offlinePair('<p>Intro</p><p>Body text</p>');

    retag(a.children[0], 'h2');
    textNode(b, 'Intro').appendData('duction');
    await tick();
    await reconnect();

    expect(a.innerHTML).toBe('<h2>Introduction</h2><p>Body text</p>');
    expect(b.innerHTML).toBe(a.innerHTML);
  });

  it('turns it back, and into a quote, on both sides', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const a = editor(docA, '<p>one</p>');
    await tick();
    const b = editor(docB);
    await tick();

    retag(a.children[0], 'h1');
    await tick();
    expect(b.innerHTML).toBe('<h1>one</h1>');
    retag(b.children[0], 'blockquote');
    await tick();
    expect(a.innerHTML).toBe('<blockquote>one</blockquote>');
    retag(a.children[0], 'p');
    await tick();
    expect(b.innerHTML).toBe('<p>one</p>');
  });

  it('keeps the formatting someone adds while the other person changes the block type', async () => {
    const { a, b, reconnect } = await offlinePair('<p>Title words</p>');

    retag(a.children[0], 'h1');
    wrap(b, 'words', 'em');
    await tick();
    await reconnect();

    expect(a.innerHTML).toBe('<h1>Title <em>words</em></h1>');
    expect(b.innerHTML).toBe(a.innerHTML);
  });
});

describe('lists: indenting, outdenting and splitting items while someone edits them', () => {
  function indent(root: HTMLElement, text: string) {
    const item = Array.from(root.querySelectorAll('li')).find((li) => li.firstChild?.textContent?.startsWith(text))!;
    const parent = item.previousElementSibling!;
    let nested = Array.from(parent.children).find((c) => c.tagName === 'UL' || c.tagName === 'OL');
    if (!nested) {
      nested = document.createElement('ul');
      parent.appendChild(nested);
    }
    nested.appendChild(item);
  }

  function outdent(root: HTMLElement, text: string) {
    const item = Array.from(root.querySelectorAll('li')).find((li) => li.firstChild?.textContent?.startsWith(text))!;
    const list = item.parentElement!;
    const parentItem = list.parentElement!;
    // Items after it in its list become its own sublist.
    const after = Array.from(list.children).slice(Array.from(list.children).indexOf(item) + 1);
    if (after.length) {
      const sub = document.createElement(list.tagName.toLowerCase());
      after.forEach((li) => sub.appendChild(li));
      item.appendChild(sub);
    }
    parentItem.after(item);
    if (!list.children.length) list.remove();
  }

  it('keeps typing inside an item someone indents at the same time', async () => {
    const { a, b, reconnect } = await offlinePair('<ul><li>parent</li><li>child<ul><li>grandchild</li></ul></li></ul>');

    indent(a, 'child');
    textNode(b, 'grandchild').appendData(' typed');
    textNode(b, 'child').insertData(0, 'my ');
    await tick();
    await reconnect();

    expect(a.innerHTML).toBe('<ul><li>parent<ul><li>my child<ul><li>grandchild typed</li></ul></li></ul></li></ul>');
    expect(b.innerHTML).toBe(a.innerHTML);
  });

  it('keeps typing inside an item someone outdents at the same time', async () => {
    const { a, b, reconnect } = await offlinePair('<ul><li>top<ul><li>first</li><li>second</li></ul></li></ul>');

    outdent(a, 'first');
    textNode(b, 'second').appendData('!');
    textNode(b, 'first').appendData('?');
    await tick();
    await reconnect();

    expect(a.innerHTML).toBe('<ul><li>top</li><li>first?<ul><li>second!</li></ul></li></ul>');
    expect(b.innerHTML).toBe(a.innerHTML);
  });

  it('keeps an edit to a sublist when Enter splits the item that holds it', async () => {
    const { a, b, reconnect } = await offlinePair('<ul><li>two item<ul><li>nested item</li></ul></li></ul>');

    const item = a.querySelector('li')!;
    const range = document.createRange();
    range.setStart(item.firstChild!, 6);
    range.setEndAfter(item.lastChild!);
    const rest = document.createElement('li');
    rest.appendChild(range.extractContents());
    item.after(rest);
    textNode(b, 'nested').insertData(0, 'very ');
    await tick();
    await reconnect();

    expect(a.innerHTML).toBe('<ul><li>two it</li><li>em<ul><li>very nested item</li></ul></li></ul>');
    expect(b.innerHTML).toBe(a.innerHTML);
  });

  it('keeps the type and attributes of nested lists', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const html = '<ol class="steps"><li>one<ul data-type="checklist"><li data-checked="true">a</li><li>b<ol start="3"><li>c</li></ol></li></ul></li><li>two</li></ol>';
    const a = editor(docA, html);
    await tick();
    const b = editor(docB);
    await tick();
    expect(b.innerHTML).toBe(html);

    textNode(b, 'c').appendData('!');
    await tick();
    expect(a.innerHTML).toBe(html.replace('<li>c</li>', '<li>c!</li>'));
  });

  it('stores an item with text after its sublist as a nested list (it does not fit the flat model)', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const html = '<ul><li>before<ul><li>inner</li></ul>after</li></ul>';
    editor(docA, html);
    await tick();
    const b = editor(docB);
    await tick();
    expect(b.innerHTML).toBe(html);
  });

  it('switches a nested list saved by an earlier version to the flat model when its structure changes', async () => {
    const docA = new Y.Doc();
    // <ul><li>one<ul><li>two</li></ul></li></ul> the way earlier versions stored it.
    const inner = new Y.XmlElement('ul');
    const innerItem = new Y.XmlElement('li');
    innerItem.insert(0, [new Y.XmlText('two')]);
    inner.insert(0, [innerItem]);
    const item = new Y.XmlElement('li');
    item.insert(0, [new Y.XmlText('one'), inner]);
    const list = new Y.XmlElement('ul');
    list.insert(0, [item]);
    docA.getXmlFragment('content').insert(0, [list]);
    const docB = new Y.Doc();
    exchange(docA, docB);
    cleanups.push(connect(docA, docB));
    const a = editor(docA);
    const b = editor(docB);
    await tick();
    expect(a.innerHTML).toBe('<ul><li>one<ul><li>two</li></ul></li></ul>');

    const added = document.createElement('li');
    added.textContent = 'three';
    a.querySelector('ul')!.appendChild(added);
    await tick();

    expect(b.innerHTML).toBe('<ul><li>one<ul><li>two</li></ul></li><li>three</li></ul>');
    expect((docA.getXmlFragment('content').get(0) as Y.XmlElement).getAttribute('data-collab-list-model')).toBe('flat');
  });
});

describe('tables', () => {
  it('keeps cell edits when someone adds a row and a column at the same time', async () => {
    const { a, b, reconnect } = await offlinePair('<table><tbody><tr><td>a1</td><td>b1</td></tr><tr><td>a2</td><td>b2</td></tr></tbody></table>');

    const rows = a.querySelectorAll('tr');
    const row = document.createElement('tr');
    row.innerHTML = '<td>new</td><td>row</td>';
    rows[0].after(row);
    a.querySelectorAll('tr').forEach((tr, i) => {
      const cell = document.createElement('td');
      cell.textContent = `c${i}`;
      tr.insertBefore(cell, tr.children[1]);
    });
    textNode(b, 'b2').appendData('!');
    wrap(b, 'a1', 'b');
    await tick();
    await reconnect();

    expect(Array.from(a.querySelectorAll('tr')).map((tr) => Array.from(tr.children).map((td) => td.innerHTML).join('|'))).toEqual([
      '<b>a1</b>|c0|b1',
      'new|c1|row',
      'a2|c2|b2!'
    ]);
    expect(b.innerHTML).toBe(a.innerHTML);
  });
});

