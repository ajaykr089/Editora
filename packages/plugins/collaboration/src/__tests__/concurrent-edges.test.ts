import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { YjsDomBinding } from '../YjsDomBinding';

// The cases a plain CRDT merge gets wrong, and that the binding repairs: text moved to another block
// while someone types in it, typing at the edge of formatting someone adds at the same time, and two
// people opening an empty room with different content. Each is checked for an exact outcome, the same
// whichever client id is lower, and with randomised runs.

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 0x100000000;
  };
}

function exchange(a: Y.Doc, b: Y.Doc): void {
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a, Y.encodeStateVector(b)), 'relay');
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b, Y.encodeStateVector(a)), 'relay');
}

/** Keeps two docs in sync, update by update, until the returned function is called. */
function connect(a: Y.Doc, b: Y.Doc): () => void {
  const toB = (update: Uint8Array, origin: unknown) => origin !== 'relay' && Y.applyUpdate(b, update, 'relay');
  const toA = (update: Uint8Array, origin: unknown) => origin !== 'relay' && Y.applyUpdate(a, update, 'relay');
  a.on('update', toB);
  b.on('update', toA);
  return () => {
    a.off('update', toB);
    b.off('update', toA);
  };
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
  return { root, binding };
}

/** Two editors on the same document, out of sync, with chosen client ids. */
async function pair(html: string, ids: [number, number] = [1, 2]) {
  const docA = new Y.Doc();
  const docB = new Y.Doc();
  [docA.clientID, docB.clientID] = ids;
  const { root: a, binding: bindingA } = editor(docA, html);
  await tick();
  exchange(docA, docB);
  const { root: b, binding: bindingB } = editor(docB);
  await tick();
  expect(b.innerHTML).toBe(a.innerHTML);
  // Changes made here, not received: edits and the repairs they lead to.
  let made = 0;
  const count = (_update: Uint8Array, origin: unknown) => {
    if (origin !== 'relay') made++;
  };
  docA.on('update', count);
  docB.on('update', count);
  const merge = async () => {
    // Like a live connection: keep syncing until an exchange leads to no new change. A repair can move
    // text another repair attached words to, so a chain of them can take a few rounds.
    for (let round = 0; round < 12; round++) {
      const before = made;
      exchange(docA, docB);
      await tick();
      if (made === before) return;
    }
    throw new Error('the repairs did not settle within 12 rounds');
  };
  return { a, b, docA, docB, bindingA, bindingB, merge };
}

const ORDERS: Array<[number, number]> = [
  [1, 2],
  [2, 1],
  [1000, 7],
  [7, 1000]
];

function textNode(root: Node, startsWith: string): Text {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if ((node as Text).data.startsWith(startsWith)) return node as Text;
  }
  throw new Error(`no text node starting with ${startsWith}`);
}

const blocks = (root: HTMLElement) => Array.from(root.children).map((el) => el.innerHTML);

/** Splits a paragraph at `offset` of its text, the way Enter does. */
function split(paragraph: Element, offset: number): void {
  const range = document.createRange();
  const text = paragraph.firstChild as Text;
  range.setStart(text, offset);
  range.setEndAfter(paragraph.lastChild!);
  const rest = document.createElement(paragraph.tagName.toLowerCase());
  rest.appendChild(range.extractContents());
  paragraph.after(rest);
}

/** Joins a paragraph to the one before it, the way Backspace at its start does. */
function join(paragraph: Element): void {
  const previous = paragraph.previousElementSibling!;
  while (paragraph.firstChild) previous.appendChild(paragraph.firstChild);
  paragraph.remove();
  previous.normalize();
}

describe('typing into text someone moves to another paragraph at the same time', () => {
  for (const ids of ORDERS) {
    describe(`client ids ${ids}`, () => {
      it('follows the text Enter moved to the new paragraph', async () => {
        const { a, b, merge } = await pair('<p>Hello world</p>', ids);
        split(a.children[0], 6);
        textNode(b, 'Hello').insertData(8, 'XX'); // "Hello woXXrld"
        await tick();
        await merge();
        expect(blocks(a)).toEqual(['Hello ', 'woXXrld']);
        expect(b.innerHTML).toBe(a.innerHTML);
      });

      it('follows when typed at the end of the moved text', async () => {
        const { a, b, merge } = await pair('<p>Hello world</p>', ids);
        split(a.children[0], 6);
        textNode(b, 'Hello').appendData('!!');
        await tick();
        await merge();
        expect(blocks(a)).toEqual(['Hello ', 'world!!']);
        expect(b.innerHTML).toBe(a.innerHTML);
      });

      it('stays when typed exactly where Enter was pressed', async () => {
        const { a, b, merge } = await pair('<p>Hello world</p>', ids);
        split(a.children[0], 6);
        textNode(b, 'Hello').insertData(6, 'XX');
        await tick();
        await merge();
        expect(blocks(a)).toEqual(['Hello XX', 'world']);
        expect(b.innerHTML).toBe(a.innerHTML);
      });

      it('follows a paragraph joined to the one before it, wherever it was typed in it', async () => {
        const { a, b, merge } = await pair('<p>Hello </p><p>world</p>', ids);
        join(a.children[1]);
        const second = textNode(b, 'world');
        second.insertData(5, '!');
        second.insertData(2, 'XX');
        second.insertData(0, '>');
        await tick();
        await merge();
        expect(blocks(a)).toEqual(['Hello &gt;woXXrld!']);
        expect(b.innerHTML).toBe(a.innerHTML);
      });

      it('follows text dragged to another paragraph', async () => {
        const { a, b, merge } = await pair('<p>one two three</p><p>end</p>', ids);
        // Drag "two " to the start of the last paragraph: one change deletes it, inserts it there.
        textNode(a, 'one').deleteData(4, 4);
        textNode(a, 'end').insertData(0, 'two ');
        textNode(b, 'one').insertData(6, 'XX'); // "one twXXo three"
        await tick();
        await merge();
        expect(blocks(a)).toEqual(['one three', 'twXXo end']);
        expect(b.innerHTML).toBe(a.innerHTML);
      });

      it('follows text cut and pasted in two steps', async () => {
        const { a, b, merge } = await pair('<p>alpha beta gamma</p><p>end</p>', ids);
        textNode(a, 'alpha').deleteData(6, 5); // cut "beta "
        await tick();
        textNode(a, 'end').appendData(' beta '); // paste it later
        await tick();
        textNode(b, 'alpha').insertData(8, 'XX'); // "alpha beXXta gamma"
        await tick();
        await merge();
        expect(blocks(a)).toEqual(['alpha gamma', 'end beXXta ']);
        expect(b.innerHTML).toBe(a.innerHTML);
      });

      it('keeps the formatting of the moved text and of the words typed into it', async () => {
        const { a, b, merge } = await pair('<p>Hello <b>bold</b> world</p>', ids);
        const range = document.createRange();
        const p = a.children[0];
        range.setStart(p.firstChild!, 6);
        range.setEndAfter(p.lastChild!);
        const rest = document.createElement('p');
        rest.appendChild(range.extractContents());
        p.after(rest);
        textNode(b, 'bold').insertData(2, 'XX');
        textNode(b, ' world').insertData(3, 'YY');
        await tick();
        await merge();
        expect(blocks(a)).toEqual(['Hello ', '<b>boXXld</b> woYYrld']);
        expect(b.innerHTML).toBe(a.innerHTML);
      });

      it('follows a paragraph joined after a word the joiner bolded, when that word is moved', async () => {
        const { a, b, merge } = await pair('<p>one two</p><p>three</p>', ids);
        split(a.children[0], 4);
        const range = document.createRange();
        range.setStart(textNode(b, 'one'), 4);
        range.setEnd(textNode(b, 'one'), 7);
        range.surroundContents(document.createElement('b'));
        await tick();
        join(b.children[1]);
        await tick();
        await merge();
        expect(blocks(a)).toEqual(['one ', '<b>two</b>three']);
        expect(b.innerHTML).toBe(a.innerHTML);
      });

      it('keeps words typed inside a word the joiner deleted, where that word was', async () => {
        const { a, b, merge } = await pair('<p>one</p><p>two golf three</p>', ids);
        textNode(a, 'two').deleteData(4, 5); // "two three"
        await tick();
        join(a.children[1]);
        textNode(b, 'two').insertData(6, 'XX'); // "two goXXlf three"
        await tick();
        await merge();
        expect(blocks(a)).toEqual(['onetwo XXthree']);
        expect(b.innerHTML).toBe(a.innerHTML);
      });

      it('follows a list item split with Enter', async () => {
        const { a, b, merge } = await pair('<ul><li>first item</li></ul>', ids);
        split(a.querySelector('li')!, 6);
        textNode(b, 'first').insertData(8, 'XX'); // "first itXXem"
        await tick();
        await merge();
        expect(a.innerHTML).toBe('<ul><li>first </li><li>itXXem</li></ul>');
        expect(b.innerHTML).toBe(a.innerHTML);
      });

      it('follows text an undo moves back (undoing Enter joins the paragraphs again)', async () => {
        const docA = new Y.Doc();
        const docB = new Y.Doc();
        [docA.clientID, docB.clientID] = ids;
        const { root: a, binding } = editor(docA, '<p>Hello world</p>');
        const undo = new Y.UndoManager(docA.getXmlFragment('content'), { trackedOrigins: new Set([binding]) });
        await tick();
        exchange(docA, docB);
        const { root: b } = editor(docB);
        await tick();

        split(a.children[0], 6);
        await tick();
        exchange(docA, docB);
        await tick();
        expect(blocks(b)).toEqual(['Hello ', 'world']);

        // Out of sync again: A undoes the Enter while B types in the new paragraph.
        binding.runHistory(undo, false);
        await tick();
        textNode(b, 'world').insertData(2, 'XX');
        await tick();
        exchange(docA, docB);
        await tick();
        exchange(docA, docB);
        await tick();

        expect(blocks(a)).toEqual(['Hello woXXrld']);
        expect(b.innerHTML).toBe(a.innerHTML);
        // Redo still works after an undo run this way.
        binding.runHistory(undo, true);
        await tick();
        expect(blocks(a)).toEqual(['Hello ', 'woXXrld']);
      });

      it('undoes words that were typed into text someone moved, in their new place', async () => {
        const docA = new Y.Doc();
        const docB = new Y.Doc();
        [docA.clientID, docB.clientID] = ids;
        const { root: a } = editor(docA, '<p>Hello world</p>');
        await tick();
        exchange(docA, docB);
        const { root: b, binding } = editor(docB);
        const undo = new Y.UndoManager(docB.getXmlFragment('content'), { trackedOrigins: new Set([binding]) });
        await tick();

        textNode(b, 'Hello').insertData(0, 'Oh ');
        await tick();
        undo.stopCapturing();
        split(a.children[0], 6);
        textNode(b, 'Oh Hello').insertData(11, 'XX'); // "Oh Hello woXXrld"
        await tick();
        exchange(docA, docB);
        await tick();
        exchange(docA, docB);
        await tick();
        expect(blocks(a)).toEqual(['Oh Hello ', 'woXXrld']);

        // B's last edit is the "XX" the repair moved: undo removes it there, not the "Oh " before it.
        binding.runHistory(undo, false);
        await tick();
        exchange(docA, docB);
        await tick();
        expect(blocks(a)).toEqual(['Oh Hello ', 'world']);
        expect(b.innerHTML).toBe(a.innerHTML);

        binding.runHistory(undo, true);
        await tick();
        exchange(docA, docB);
        await tick();
        expect(blocks(a)).toEqual(['Oh Hello ', 'woXXrld']);
        expect(b.innerHTML).toBe(a.innerHTML);

        binding.runHistory(undo, false);
        binding.runHistory(undo, false);
        await tick();
        exchange(docA, docB);
        await tick();
        expect(blocks(a)).toEqual(['Hello ', 'world']);
        expect(b.innerHTML).toBe(a.innerHTML);
      });
    });
  }

  it('keeps the typist’s caret after their words when the words move to the new paragraph', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const { root: a } = editor(docA, '<p>Hello world</p>');
    await tick();
    exchange(docA, docB);
    const { root: b } = editor(docB);
    await tick();
    cleanups.push(connect(docA, docB));

    const text = textNode(b, 'Hello');
    text.insertData(8, 'XX');
    const range = document.createRange();
    range.setStart(text, 10); // "Hello woXX|rld"
    range.collapse(true);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    document.dispatchEvent(new Event('selectionchange')); // what a browser fires (jsdom does not)
    await tick();

    split(a.children[0], 6);
    await tick();
    await tick();

    expect(blocks(b)).toEqual(['Hello ', 'woXXrld']);
    const sel = window.getSelection()!;
    const before = document.createRange();
    before.setStart(b.children[1], 0);
    before.setEnd(sel.anchorNode!, sel.anchorOffset);
    expect(b.children[1].contains(sel.anchorNode)).toBe(true);
    expect(before.toString()).toBe('woXX');
  });

  it('randomised splits and joins against typing: every word lands once, next to the character it was typed after (400 runs)', async () => {
    for (let seed = 1; seed <= 400; seed++) {
      const random = rng(seed * 7919);
      const ids: [number, number] = random() < 0.5 ? [1 + Math.floor(random() * 50), 100 + Math.floor(random() * 50)] : [100 + Math.floor(random() * 50), 1 + Math.floor(random() * 50)];
      const { a, b, merge } = await pair('<p>alpha beta gamma</p><p>delta epsilon</p><p>zeta eta theta</p>', ids);

      for (let step = 0; step < 1 + Math.floor(random() * 3); step++) {
        const paragraphs = Array.from(a.children);
        if (random() < 0.5 || paragraphs.length < 2) {
          const p = paragraphs[Math.floor(random() * paragraphs.length)];
          const length = (p.textContent ?? '').length;
          if (length > 1 && p.childNodes.length === 1) split(p, 1 + Math.floor(random() * (length - 1)));
        } else {
          join(paragraphs[1 + Math.floor(random() * (paragraphs.length - 1))]);
        }
        await tick();
      }

      const words: string[] = [];
      for (let step = 0; step < 1 + Math.floor(random() * 3); step++) {
        const nodes = Array.from(b.children).map((p) => p.firstChild as Text).filter(Boolean);
        const node = nodes[Math.floor(random() * nodes.length)];
        let at = Math.floor(random() * (node.data.length + 1));
        if (node.data.lastIndexOf('{', at - 1) > node.data.lastIndexOf('}', at - 1)) at = node.data.indexOf('}', at) + 1;
        const word = `{${step}}`;
        node.insertData(at, word);
        words.push(word);
        await tick();
      }
      // Where each word was typed: right after a character, or (at the start of a paragraph) right before one.
      const contexts = words.map((word) => {
        const p = Array.from(b.children).find((el) => (el.textContent ?? '').includes(word))!;
        const text = p.textContent ?? '';
        const at = text.indexOf(word);
        let left = at - 1;
        while (left >= 0 && text[left] === '}') left = text.lastIndexOf('{', left) - 1; // skip other typed words
        let right = at + word.length;
        while (text[right] === '{') right = text.indexOf('}', right) + 1; // skip other typed words
        return left >= 0 ? { left: text[left] } : { right: text[right] };
      });

      await merge();
      expect(a.innerHTML, `seed ${seed}`).toBe(b.innerHTML);
      const all = a.textContent ?? '';
      words.forEach((word, i) => {
        expect(all.split(word).length - 1, `seed ${seed} ${word}`).toBe(1);
        const p = Array.from(a.children).find((el) => (el.textContent ?? '').includes(word))!;
        const text = (p.textContent ?? '').replace(/\{\d\}/g, (w) => (w === word ? w : ''));
        const at = text.indexOf(word);
        const context = contexts[i];
        if ('left' in context) expect(text[at - 1], `seed ${seed} ${word} in "${text}"`).toBe(context.left);
        else if (context.right !== undefined) expect(text[at + word.length], `seed ${seed} ${word} in "${text}"`).toBe(context.right);
      });
      cleanups.splice(0).forEach((cleanup) => cleanup());
      document.body.innerHTML = '';
    }
  }, 120_000);
});

describe('two people splitting one paragraph at once', () => {
  for (const ids of ORDERS) {
    describe(`client ids ${ids}`, () => {
      it('puts the new paragraphs in the order of the places they were split at', async () => {
        const { a, b, merge } = await pair('<p>one two three four</p>', ids);
        split(a.children[0], 8);
        split(b.children[0], 14);
        await tick();
        await merge();
        expect(blocks(a)).toEqual(['one two ', 'three ', 'four']);
        expect(b.innerHTML).toBe(a.innerHTML);
      });

      it('keeps words typed into a new paragraph that has to move', async () => {
        const { a, b, merge } = await pair('<p>one two three four</p>', ids);
        split(a.children[0], 14);
        split(b.children[0], 4);
        textNode(b, 'two').insertData(2, 'XX');
        await tick();
        await merge();
        expect(blocks(a)).toEqual(['one ', 'twXXo three ', 'four']);
        expect(b.innerHTML).toBe(a.innerHTML);
      });

      it('orders a split against a join followed by a split', async () => {
        const { a, b, merge } = await pair('<p>one two</p><p>three four</p>', ids);
        split(a.children[0], 4);
        join(b.children[1]);
        split(b.children[0], 12);
        await tick();
        await merge();
        expect(blocks(a)).toEqual(['one ', 'twothree', ' four']);
        expect(b.innerHTML).toBe(a.innerHTML);
      });
    });
  }
});

describe('both people splitting, joining, typing, deleting and formatting at once', () => {
  const WORDS = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india', 'juliet', 'kilo', 'lima', 'mike', 'november', 'oscar', 'papa'];
  const START = `<p>${WORDS.slice(0, 4).join(' ')}</p><p>${WORDS.slice(4, 8).join(' ')}</p><p>${WORDS.slice(8, 12).join(' ')}</p><p>${WORDS.slice(12).join(' ')}</p>`;

  /** The text node holding `word` whole, and where. */
  function findWord(root: HTMLElement, word: string): { node: Text; at: number } | null {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      const at = node.data.indexOf(word);
      if (at >= 0) return { node, at };
    }
    return null;
  }

  async function randomEdit(root: HTMLElement, random: () => number, side: string, step: number, log: { typed: string[]; deleted: string[]; bolded: string[] }) {
    const roll = random();
    const paragraphs = Array.from(root.children);
    if (roll < 0.2) {
      const p = paragraphs[Math.floor(random() * paragraphs.length)];
      const nodes = Array.from(p.childNodes).filter((n): n is Text => n.nodeType === Node.TEXT_NODE && (n as Text).data.length > 1);
      const node = nodes[Math.floor(random() * nodes.length)];
      if (!node) return;
      let at = 1 + Math.floor(random() * (node.data.length - 1));
      if (node.data.lastIndexOf('{', at - 1) > node.data.lastIndexOf('}', at - 1)) at = node.data.indexOf('}', at) + 1;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEndAfter(p.lastChild!);
      const rest = document.createElement('p');
      rest.appendChild(range.extractContents());
      p.after(rest);
    } else if (roll < 0.4) {
      if (paragraphs.length < 2) return;
      const p = paragraphs[1 + Math.floor(random() * (paragraphs.length - 1))];
      const previous = p.previousElementSibling!;
      while (p.firstChild) previous.appendChild(p.firstChild);
      p.remove();
      previous.normalize();
    } else if (roll < 0.65) {
      const nodes = Array.from(root.querySelectorAll('p')).flatMap((p) => Array.from(p.childNodes)).filter((n): n is Text => n.nodeType === Node.TEXT_NODE);
      const node = nodes[Math.floor(random() * nodes.length)];
      if (!node) return;
      let at = Math.floor(random() * (node.data.length + 1));
      if (node.data.lastIndexOf('{', at - 1) > node.data.lastIndexOf('}', at - 1)) at = node.data.indexOf('}', at) + 1;
      const word = `{${side}${step}}`;
      node.insertData(at, word);
      log.typed.push(word);
    } else if (roll < 0.82) {
      const candidates = WORDS.filter((w) => !log.deleted.includes(w) && findWord(root, w));
      const word = candidates[Math.floor(random() * candidates.length)];
      if (!word) return;
      const found = findWord(root, word)!;
      found.node.deleteData(found.at, word.length);
      log.deleted.push(word);
    } else {
      const candidates = WORDS.filter((w) => !log.deleted.includes(w) && findWord(root, w));
      const word = candidates[Math.floor(random() * candidates.length)];
      if (!word) return;
      const found = findWord(root, word)!;
      if (found.node.parentElement?.tagName === 'B') return;
      const range = document.createRange();
      range.setStart(found.node, found.at);
      range.setEnd(found.node, found.at + word.length);
      range.surroundContents(document.createElement('b'));
      log.bolded.push(word);
    }
    await tick();
  }

  it('converges with nothing repeated, nothing deleted coming back, and formatting kept (300 runs)', async () => {
    for (let seed = 1; seed <= 300; seed++) {
      const random = rng(seed * 15485863);
      const ids: [number, number] = random() < 0.5 ? [1 + Math.floor(random() * 50), 100 + Math.floor(random() * 50)] : [100 + Math.floor(random() * 50), 1 + Math.floor(random() * 50)];
      const { a, b, merge } = await pair(START, ids);
      const logA = { typed: [] as string[], deleted: [] as string[], bolded: [] as string[] };
      const logB = { typed: [] as string[], deleted: [] as string[], bolded: [] as string[] };
      for (let step = 0; step < 4; step++) {
        if (random() < 0.5) await randomEdit(a, random, 'A', step, logA);
        else await randomEdit(b, random, 'B', step, logB);
      }
      await merge().catch((error: Error) => {
        throw new Error(`seed ${seed}: ${error.message}`);
      });

      const where = `seed ${seed}: ${a.innerHTML}`;
      // The same document; a screen may still show two bold runs side by side that the other draws as one.
      const shown = (root: HTMLElement) => root.innerHTML.replace(/<\/b><b>/g, '');
      expect(shown(a), `seed ${seed}`).toBe(shown(b));
      const text = a.textContent ?? '';
      for (const word of [...logA.typed, ...logB.typed]) expect(text.split(word).length - 1, `${where} ${word}`).toBe(1);
      const plain = text.replace(/\{[AB]\d\}/g, '');
      const deleted = new Set([...logA.deleted, ...logB.deleted]);
      for (const word of WORDS) expect(plain.split(word).length - 1, `${where} ${word}`).toBe(deleted.has(word) ? 0 : 1);
      for (const word of [...logA.bolded, ...logB.bolded]) {
        if (deleted.has(word)) continue;
        const letters = Array.from(a.querySelectorAll('b')).map((el) => el.textContent ?? '').join('').replace(/\{[AB]\d\}/g, '');
        expect(letters.includes(word) || word.split('').every((ch) => letters.includes(ch)), `${where} bold ${word}`).toBe(true);
      }
      cleanups.splice(0).forEach((cleanup) => cleanup());
      document.body.innerHTML = '';
    }
  }, 300_000);
});

describe('typing at the edge of formatting someone adds at the same time', () => {
  for (const ids of ORDERS) {
    describe(`client ids ${ids}`, () => {
      function bold(root: HTMLElement, from: number, to: number, tag = 'b', attrs: Record<string, string> = {}) {
        const range = document.createRange();
        const text = root.firstChild!.firstChild as Text;
        range.setStart(text, from);
        range.setEnd(text, to);
        const el = document.createElement(tag);
        Object.entries(attrs).forEach(([name, value]) => el.setAttribute(name, value));
        range.surroundContents(el);
      }

      it('keeps text typed right before the new formatting outside it', async () => {
        const { a, b, merge } = await pair('<p>The fox ran.</p>', ids);
        bold(a, 4, 7);
        textNode(b, 'The').insertData(4, 'red ');
        await tick();
        await merge();
        expect(a.innerHTML).toBe('<p>The red <b>fox</b> ran.</p>');
        expect(b.innerHTML).toBe(a.innerHTML);
      });

      it('keeps text typed right after the new formatting outside it', async () => {
        const { a, b, merge } = await pair('<p>The fox ran.</p>', ids);
        bold(a, 4, 7);
        textNode(b, 'The').insertData(7, 'es');
        await tick();
        await merge();
        expect(a.innerHTML).toBe('<p>The <b>fox</b>es ran.</p>');
        expect(b.innerHTML).toBe(a.innerHTML);
      });

      it('keeps text typed at both edges of a new link outside it', async () => {
        const { a, b, merge } = await pair('<p>see the docs now</p>', ids);
        bold(a, 8, 12, 'a', { href: 'https://example.com/' });
        const text = textNode(b, 'see');
        text.insertData(12, '!');
        text.insertData(8, '>');
        await tick();
        await merge();
        expect(a.innerHTML).toBe('<p>see the &gt;<a href="https://example.com/">docs</a>! now</p>');
        expect(b.innerHTML).toBe(a.innerHTML);
      });

      it('keeps text typed at the edge of removed formatting as it was typed', async () => {
        const { a, b, merge } = await pair('<p>The <b>fox</b> ran.</p>', ids);
        const mark = a.querySelector('b')!;
        mark.replaceWith(...Array.from(mark.childNodes));
        textNode(b, 'fox').appendData('es'); // typed inside the bold, at its end
        await tick();
        await merge();
        expect(a.innerHTML).toBe('<p>The fox<b>es</b> ran.</p>');
        expect(b.innerHTML).toBe(a.innerHTML);
      });

      it('leaves text typed inside the formatted words formatted (the formatter selected it)', async () => {
        const { a, b, merge } = await pair('<p>The fox ran.</p>', ids);
        bold(a, 4, 7);
        textNode(b, 'The').insertData(5, 'XX');
        await tick();
        await merge();
        expect(a.innerHTML).toBe('<p>The <b>fXXox</b> ran.</p>');
        expect(b.innerHTML).toBe(a.innerHTML);
      });
    });
  }

  it('randomised: text typed at the edge of formatting added at the same time keeps the formatting it was typed with (400 runs)', async () => {
    const marks: Array<[string, Record<string, string>]> = [
      ['b', {}],
      ['i', {}],
      ['a', { href: 'https://example.com/x' }],
      ['span', { class: 'hl' }]
    ];
    for (let seed = 1; seed <= 400; seed++) {
      const random = rng(seed * 104729);
      const ids: [number, number] = random() < 0.5 ? [1 + Math.floor(random() * 50), 100 + Math.floor(random() * 50)] : [100 + Math.floor(random() * 50), 1 + Math.floor(random() * 50)];
      const start = random() < 0.3 ? '<p>The quick <i>brown</i> fox jumps.</p>' : '<p>The quick brown fox jumps.</p>';
      const { a, b, merge } = await pair(start, ids);

      // A formats a stretch of one text node.
      const nodes = Array.from(a.querySelectorAll('p')).flatMap((p) => Array.from(p.childNodes)).filter((n): n is Text => n.nodeType === Node.TEXT_NODE && (n as Text).data.length > 2);
      const node = nodes[Math.floor(random() * nodes.length)];
      const from = Math.floor(random() * (node.data.length - 1));
      const to = from + 1 + Math.floor(random() * (node.data.length - from - 1));
      const [tag, attrs] = marks[Math.floor(random() * marks.length)];
      // Offsets in the paragraph's text, to type at on B.
      const before = document.createRange();
      before.setStart(a.querySelector('p')!, 0);
      before.setEnd(node, from);
      const edgeStart = before.toString().length;
      const edgeEnd = edgeStart + (to - from);
      const range = document.createRange();
      range.setStart(node, from);
      range.setEnd(node, to);
      const el = document.createElement(tag);
      Object.entries(attrs).forEach(([name, value]) => el.setAttribute(name, value));
      range.surroundContents(el);

      // B types at one edge (or both), unaware.
      const word = '{w}';
      const edge = random() < 0.5 ? edgeStart : edgeEnd;
      const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      let count = 0;
      let target: Text | null = null;
      let offset = 0;
      for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
        if (edge <= count + n.data.length) {
          target = n;
          offset = edge - count;
          break;
        }
        count += n.data.length;
      }
      target!.insertData(offset, word);
      // What B sees around its word: the marks it sits in.
      const marksAround = (root: HTMLElement) => {
        const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
          if (!n.data.includes(word)) continue;
          const names: string[] = [];
          for (let p = n.parentElement; p && p !== root && p.tagName !== 'P'; p = p.parentElement) names.push(p.tagName.toLowerCase() + (p.getAttribute('class') ?? ''));
          return names.sort().join(',');
        }
        return null;
      };
      const typedWith = marksAround(b);
      await tick();
      await merge();

      expect(a.innerHTML, `seed ${seed}`).toBe(b.innerHTML);
      expect(a.textContent!.split(word).length - 1, `seed ${seed}`).toBe(1);
      expect(marksAround(a), `seed ${seed}: ${a.innerHTML}`).toBe(typedWith);
      cleanups.splice(0).forEach((cleanup) => cleanup());
      document.body.innerHTML = '';
    }
  }, 120_000);
});

describe('two people opening an empty room at the same moment', () => {
  async function openTogether(htmlA: string, htmlB: string, ids: [number, number]) {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    [docA.clientID, docB.clientID] = ids;
    const { root: a } = editor(docA, htmlA);
    const { root: b } = editor(docB, htmlB);
    await tick();
    exchange(docA, docB);
    await tick();
    exchange(docA, docB);
    await tick();
    return { a, b, docA, docB };
  }

  for (const ids of ORDERS) {
    it(`ends with one starting content when they start from different content (client ids ${ids})`, async () => {
      const { a, b } = await openTogether('<p>Draft from Ana</p>', '<p>Template from Bob</p><p>Second line</p>', ids);
      expect(a.innerHTML).toBe(b.innerHTML);
      expect(['<p>Draft from Ana</p>', '<p>Template from Bob</p><p>Second line</p>']).toContain(a.innerHTML);
    });
  }

  it('picks the same starting content whichever client is lower', async () => {
    const results = new Set<string>();
    for (const ids of ORDERS) {
      const { a } = await openTogether('<p>Draft from Ana</p>', '<p>Template from Bob</p>', ids);
      results.add(a.innerHTML);
      cleanups.splice(0).forEach((cleanup) => cleanup());
      document.body.innerHTML = '';
    }
    expect(results.size).toBe(1);
  });

  it('settles three different starting contents to one, and keeps what is typed afterwards', async () => {
    const docs = [new Y.Doc(), new Y.Doc(), new Y.Doc()];
    const roots = docs.map((doc, i) => editor(doc, `<p>start ${i}</p>`).root);
    await tick();
    for (let round = 0; round < 2; round++) {
      exchange(docs[0], docs[1]);
      exchange(docs[1], docs[2]);
      exchange(docs[0], docs[2]);
      await tick();
    }
    expect(roots[1].innerHTML).toBe(roots[0].innerHTML);
    expect(roots[2].innerHTML).toBe(roots[0].innerHTML);
    expect(roots[0].children.length).toBe(1);

    (roots[2].querySelector('p')!.firstChild as Text).appendData(' and more');
    await tick();
    exchange(docs[2], docs[0]);
    await tick();
    expect(roots[0].textContent).toMatch(/^start \d and more$/);
  });

  it('still keeps one copy when the starting content is the same', async () => {
    const { a, b } = await openTogether('<p>Same</p>', '<p>Same</p>', [3, 4]);
    expect(a.innerHTML).toBe('<p>Same</p>');
    expect(b.innerHTML).toBe('<p>Same</p>');
  });
});
