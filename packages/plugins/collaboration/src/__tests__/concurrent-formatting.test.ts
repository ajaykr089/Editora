import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { YjsDomBinding } from '../YjsDomBinding';

// Inline formatting is stored as attributes on one Y.XmlText per block, so two people formatting the same
// sentence while out of sync merge their changes instead of both re-inserting the rest of the sentence.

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

function editor(doc: Y.Doc, html = '') {
  const root = document.createElement('div');
  root.setAttribute('contenteditable', 'true');
  root.innerHTML = html;
  document.body.appendChild(root);
  const binding = new YjsDomBinding(root, doc, doc.getXmlFragment('content'));
  cleanups.push(() => binding.destroy());
  return root;
}

/** Two editors on the same document, synced, then cut off from each other. */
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

/** Wraps the first occurrence of `text` inside `root` in a new `tag` element, as execCommand('bold') would. */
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

function caretAt(node: Node, offset: number) {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
}

describe('concurrent inline formatting', () => {
  it('keeps both changes when one person bolds "The" and the other italicises "ran" while out of sync', async () => {
    const { a, b, reconnect } = await offlinePair('<p>The fox ran.</p>');

    wrap(a, 'The', 'b');
    wrap(b, 'ran', 'i');
    await tick();
    await reconnect();

    expect(a.textContent).toBe('The fox ran.');
    expect(b.innerHTML).toBe(a.innerHTML);
    expect(a.innerHTML).toBe('<p><b>The</b> fox <i>ran</i>.</p>');
  });

  it('merges overlapping formatting of the same words', async () => {
    const { a, b, reconnect } = await offlinePair('<p>The quick fox.</p>');

    wrap(a, 'The quick', 'strong');
    wrap(b, 'quick fox', 'em');
    await tick();
    await reconnect();

    expect(a.textContent).toBe('The quick fox.');
    expect(b.innerHTML).toBe(a.innerHTML);
    expect(a.querySelector('strong')?.textContent).toBe('The quick');
    expect(Array.from(a.querySelectorAll('em')).map((em) => em.textContent).join('')).toBe('quick fox');
  });

  it('keeps text typed into words someone else formatted at the same time', async () => {
    const { a, b, reconnect } = await offlinePair('<p>The fox ran.</p>');

    wrap(a, 'The fox ran', 'b');
    (b.firstChild!.firstChild as Text).insertData(4, 'red ');
    await tick();
    await reconnect();

    expect(a.textContent).toBe('The red fox ran.');
    expect(b.innerHTML).toBe(a.innerHTML);
    expect(a.querySelector('b')?.textContent).toBe('The red fox ran');
  });

  it('merges a link added on one side with formatting removed on the other', async () => {
    const { a, b, reconnect } = await offlinePair('<p><b>Read</b> the docs.</p>');

    wrap(a, 'docs', 'a', { href: 'https://example.com/docs' });
    const bold = b.querySelector('b')!;
    bold.replaceWith(...Array.from(bold.childNodes));
    await tick();
    await reconnect();

    expect(b.innerHTML).toBe(a.innerHTML);
    expect(a.innerHTML).toBe('<p>Read the <a href="https://example.com/docs">docs</a>.</p>');
  });

  it('stores formatting as attributes of one text per paragraph', async () => {
    const doc = new Y.Doc();
    editor(doc, '<p>Hello <strong>bold <em>both</em></strong> and <a href="https://example.com">a link</a><br></p>');
    await tick();

    const paragraph = doc.getXmlFragment('content').get(0) as Y.XmlElement;
    expect(paragraph.length).toBe(1);
    const text = paragraph.get(0) as Y.XmlText;
    expect(text).toBeInstanceOf(Y.XmlText);
    const delta = text.toDelta() as Array<{ insert: unknown; attributes?: Record<string, unknown> }>;
    expect(delta.map((op) => (typeof op.insert === 'string' ? op.insert : (op.insert as Y.XmlElement).nodeName))).toEqual([
      'Hello ',
      'bold ',
      'both',
      ' and ',
      'a link',
      'br'
    ]);
    expect(Object.keys(delta[2].attributes ?? {}).sort()).toEqual(['em', 'strong']);
  });
});

describe('what the text model leaves alone', () => {
  it('does not re-render a paragraph whose marks are nested in a different order', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const a = editor(docA, '<p><i><b>x</b></i> y</p><p>two</p>');
    await tick();
    const b = editor(docB);
    await tick();

    const before = a.querySelector('i');
    (b.lastElementChild!.firstChild as Text).appendData('!');
    await tick();

    expect(a.querySelector('i')).toBe(before);
    expect(a.lastElementChild!.textContent).toBe('two!');
  });

  it('keeps widgets that are not editable in place exactly as written, side by side', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const mention = '<span class="mention" data-id="7" contenteditable="false"><span class="at">@</span><span>Ana</span></span>';
    const html = `<p>Hi ${mention}${mention} <img src="https://example.com/a.png" alt=""> ok</p>`;
    const a = editor(docA, html);
    await tick();
    const b = editor(docB);
    await tick();

    expect(b.innerHTML).toBe(html);
    (a.firstChild!.firstChild as Text).insertData(0, 'Oh, ');
    await tick();
    expect(b.innerHTML).toBe(a.innerHTML);
    expect(b.querySelectorAll('.mention')).toHaveLength(2);
  });

  it('still mirrors a list item that holds a nested list', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const a = editor(docA, '<ul><li>one <b>bold</b><ul><li>inner</li></ul></li></ul>');
    await tick();
    const b = editor(docB);
    await tick();
    expect(b.innerHTML).toBe(a.innerHTML);

    wrap(b, 'inner', 'u');
    await tick();
    expect(a.innerHTML).toBe('<ul><li>one <b>bold</b><ul><li><u>inner</u></li></ul></li></ul>');
  });

  it("keeps the caret where it was when a peer formats the paragraph it is in", async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const a = editor(docA, '<p>The fox ran away.</p>');
    await tick();
    const b = editor(docB);
    await tick();

    caretAt(a.firstChild!.firstChild!, 14); // "The fox ran aw|ay."
    wrap(b, 'fox', 'b');
    await tick();

    const sel = window.getSelection()!;
    const range = document.createRange();
    range.setStart(a.firstChild!, 0);
    range.setEnd(sel.anchorNode!, sel.anchorOffset);
    expect(range.toString()).toBe('The fox ran aw');
  });
});

describe('documents stored before formatting became text attributes', () => {
  function oldShapeDoc(): Y.Doc {
    // <p>Hello <strong>world</strong>, again.</p> as earlier versions stored it: one Y node per DOM node.
    const doc = new Y.Doc();
    const strong = new Y.XmlElement('strong');
    strong.insert(0, [new Y.XmlText('world')]);
    const p = new Y.XmlElement('p');
    p.insert(0, [new Y.XmlText('Hello '), strong, new Y.XmlText(', again.')]);
    doc.getXmlFragment('content').insert(0, [p]);
    return doc;
  }

  it('load as before', async () => {
    const root = editor(oldShapeDoc());
    await tick();
    expect(root.innerHTML).toBe('<p>Hello <strong>world</strong>, again.</p>');
  });

  it('keep their shape, and merge concurrent typing, while only text changes', async () => {
    const docA = oldShapeDoc();
    const docB = new Y.Doc();
    exchange(docA, docB);
    const a = editor(docA);
    const b = editor(docB);
    await tick();

    (a.querySelector('strong')!.firstChild as Text).appendData('s');
    (b.firstChild!.lastChild as Text).appendData('!');
    await tick();
    exchange(docA, docB);
    await tick();

    expect(a.innerHTML).toBe('<p>Hello <strong>worlds</strong>, again.!</p>');
    expect(b.innerHTML).toBe(a.innerHTML);
    expect((docA.getXmlFragment('content').get(0) as Y.XmlElement).length).toBe(3);
  });

  it('switch a paragraph to one formatted text the first time its formatting changes', async () => {
    const docA = oldShapeDoc();
    const docB = new Y.Doc();
    exchange(docA, docB);
    cleanups.push(connect(docA, docB));
    const a = editor(docA);
    const b = editor(docB);
    await tick();

    wrap(a, 'again', 'i');
    await tick();

    const paragraph = docA.getXmlFragment('content').get(0) as Y.XmlElement;
    expect(paragraph.length).toBe(1);
    expect(paragraph.get(0)).toBeInstanceOf(Y.XmlText);
    expect(a.innerHTML).toBe('<p>Hello <strong>world</strong>, <i>again</i>.</p>');
    expect(b.innerHTML).toBe(a.innerHTML);
  });
});

describe('formatting written by a hostile peer', () => {
  it('does not render executable marks or event-handler attributes', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const victim = editor(docA, '<p>hello world</p>');
    await tick();

    const text = (docB.getXmlFragment('content').get(0) as Y.XmlElement).get(0) as Y.XmlText;
    text.format(0, 5, { script: {}, 'span [["onclick","x"]]': { onclick: 'window.__pwned = 1' } });
    text.format(6, 5, { 'a [["href","javascript:alert(1)"]]': { href: 'javascript:alert(1)' }, 'not a tag!': {} });
    text.insertEmbed(11, { arbitrary: 'value' });
    await tick();

    expect(victim.querySelector('script')).toBeNull();
    expect(victim.querySelector('[onclick]')).toBeNull();
    expect(victim.querySelector('a')?.hasAttribute('href')).toBe(false);
    expect(victim.textContent).toBe('hello world');
  });
});
