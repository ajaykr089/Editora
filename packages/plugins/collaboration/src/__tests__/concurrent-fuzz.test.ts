import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { YjsDomBinding } from '../YjsDomBinding';

// Randomised concurrent edits between two clients that are out of sync, checked against what must hold
// whatever the edits were: both sides end up with the same document, formatting never changes the text,
// and nothing typed is repeated or lost.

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

async function pair(html: string, clientIds?: [number, number]) {
  const docA = new Y.Doc();
  const docB = new Y.Doc();
  if (clientIds) [docA.clientID, docB.clientID] = clientIds;
  const a = editor(docA, html);
  await tick();
  exchange(docA, docB);
  const b = editor(docB);
  await tick();
  return { a, b, docA, docB };
}

function textNodes(root: Node): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text);
  return nodes;
}

const MARKS: Array<[string, Record<string, string>]> = [
  ['b', {}],
  ['i', {}],
  ['u', {}],
  ['a', { href: 'https://example.com/x' }],
  ['span', { class: 'hl' }],
  ['span', { style: 'color: red;' }],
  ['span', { class: 'rte-track-insert', 'data-track-change': 'insert', contenteditable: 'false', 'data-track-author': 'A' }]
];

/** Wraps a random stretch of one text node in a random mark, or unwraps a random mark. */
function randomFormat(root: HTMLElement, random: () => number): void {
  const marks = root.querySelectorAll('b, i, u, a, span');
  if (marks.length && random() < 0.3) {
    const mark = marks[Math.floor(random() * marks.length)];
    mark.replaceWith(...Array.from(mark.childNodes));
    return;
  }
  const nodes = textNodes(root).filter((node) => node.data.length > 1);
  if (!nodes.length) return;
  const node = nodes[Math.floor(random() * nodes.length)];
  const start = Math.floor(random() * (node.data.length - 1));
  const end = start + 1 + Math.floor(random() * (node.data.length - start - 1));
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  const [tag, attrs] = MARKS[Math.floor(random() * MARKS.length)];
  const el = document.createElement(tag);
  Object.entries(attrs).forEach(([name, value]) => el.setAttribute(name, value));
  range.surroundContents(el);
}

let word = 0;
/** Types a unique word into, or deletes a few characters from, a random text node. */
function randomType(root: HTMLElement, random: () => number): void {
  const nodes = textNodes(root);
  if (!nodes.length) return;
  const node = nodes[Math.floor(random() * nodes.length)];
  if (random() < 0.7 || node.data.length < 3) {
    node.insertData(Math.floor(random() * (node.data.length + 1)), `<w${word++}>`);
  } else {
    const at = Math.floor(random() * (node.data.length - 2));
    node.deleteData(at, 1 + Math.floor(random() * 2));
  }
}


/** Splits a random paragraph or list item at a random point (Enter), adds an item, or indents one (Tab). */
function randomStructure(root: HTMLElement, random: () => number): void {
  const roll = random();
  const holders = Array.from(root.querySelectorAll('p, li'));
  if (roll < 0.1) {
    // Change a paragraph's block type.
    const blocks = Array.from(root.querySelectorAll(':scope > :is(p, h2, blockquote)'));
    const block = blocks[Math.floor(random() * blocks.length)];
    if (!block) return;
    const next = document.createElement(['p', 'h2', 'blockquote'][Math.floor(random() * 3)]);
    while (block.firstChild) next.appendChild(block.firstChild);
    block.replaceWith(next);
    return;
  }
  if (roll < 0.2) {
    // Outdent a nested item (it takes the items after it along as its sublist).
    const nestedItems = Array.from(root.querySelectorAll('li li'));
    const item = nestedItems[Math.floor(random() * nestedItems.length)];
    if (!item) return;
    const list = item.parentElement!;
    const after = Array.from(list.children).slice(Array.from(list.children).indexOf(item) + 1);
    if (after.length) {
      let sub = Array.from(item.children).find((c) => c.tagName === 'UL');
      if (!sub) {
        sub = document.createElement('ul');
        item.appendChild(sub);
      }
      after.forEach((li) => sub!.appendChild(li));
    }
    list.parentElement!.after(item);
    if (!list.children.length) list.remove();
    return;
  }
  if (roll < 0.5) {
    const holder = holders[Math.floor(random() * holders.length)];
    const text = Array.from(holder.childNodes).find((n) => n.nodeType === Node.TEXT_NODE && (n as Text).data.length > 1) as Text | undefined;
    if (!text) return;
    const range = document.createRange();
    range.setStart(text, 1 + Math.floor(random() * (text.data.length - 1)));
    range.setEndAfter(holder.lastChild!);
    const rest = document.createElement(holder.tagName.toLowerCase());
    rest.appendChild(range.extractContents());
    holder.after(rest);
  } else if (roll < 0.75) {
    const items = root.querySelectorAll('li');
    const item = document.createElement('li');
    item.textContent = 'added';
    const at = items[Math.floor(random() * items.length)];
    at.parentElement!.insertBefore(item, at);
  } else {
    const items = Array.from(root.querySelectorAll('li')).filter((li) => li.previousElementSibling?.tagName === 'LI');
    if (!items.length) return;
    const item = items[Math.floor(random() * items.length)];
    const parent = item.previousElementSibling!;
    let nested = Array.from(parent.children).find((c) => c.tagName === 'UL');
    if (!nested) {
      nested = document.createElement('ul');
      parent.appendChild(nested);
    }
    nested.appendChild(item);
  }
}

const BLOCK_INSIDE_MARK = ':is(b, i, u, a, span, strong, em) :is(p, ul, ol, li, div, table)';

const START = '<p>The quick brown fox jumps over the lazy dog.</p><p>Pack my box with five dozen liquor jugs.</p><ul><li>one item</li><li>two item<ul><li>nested item</li></ul></li></ul><p>End.</p>';

// Hundreds of runs each: allow them time.
const FUZZ_TIMEOUT = 120_000;

describe('random concurrent edits', () => {
  it('formatting on one side never changes the text typed on the other (300 runs)', async () => {
    for (let seed = 1; seed <= 300; seed++) {
      const random = rng(seed);
      const { a, b, docA, docB } = await pair(START);
      const steps = 1 + Math.floor(random() * 6);
      for (let step = 0; step < steps; step++) {
        randomFormat(a, random);
        await tick();
        randomType(b, random);
        await tick();
      }
      const typed = b.textContent;
      exchange(docA, docB);
      await tick();

      expect(a.innerHTML, `seed ${seed}`).toBe(b.innerHTML);
      expect(a.textContent, `seed ${seed}`).toBe(typed);
      cleanups.splice(0).forEach((cleanup) => cleanup());
      document.body.innerHTML = '';
    }
  }, FUZZ_TIMEOUT);

  it('formatting on both sides converges without changing the text (300 runs)', async () => {
    for (let seed = 1000; seed < 1300; seed++) {
      const random = rng(seed);
      const { a, b, docA, docB } = await pair(START);
      const text = a.textContent;
      const steps = 1 + Math.floor(random() * 5);
      for (let step = 0; step < steps; step++) {
        randomFormat(a, random);
        randomFormat(b, random);
        await tick();
      }
      exchange(docA, docB);
      await tick();

      expect(a.innerHTML, `seed ${seed}`).toBe(b.innerHTML);
      expect(a.textContent, `seed ${seed}`).toBe(text);
      expect(a.querySelector('a a'), `seed ${seed}`).toBeNull();
      cleanups.splice(0).forEach((cleanup) => cleanup());
      document.body.innerHTML = '';
    }
  }, FUZZ_TIMEOUT);

  it('paragraphs added and removed on one side keep every word typed on the other, once (200 runs)', async () => {
    for (let seed = 2000; seed < 2200; seed++) {
      const random = rng(seed);
      const { a, b, docA, docB } = await pair('<p>alpha</p><p>beta</p><p>gamma</p><p>delta</p><p>epsilon</p>');
      const typedWords: string[] = [];
      const steps = 1 + Math.floor(random() * 4);
      for (let step = 0; step < steps; step++) {
        // A: add or remove a paragraph (never one B types into: those are the last two).
        const ps = a.querySelectorAll('p');
        if (random() < 0.5 && ps.length > 3) {
          ps[Math.floor(random() * (ps.length - 2))].remove();
        } else {
          const p = document.createElement('p');
          p.textContent = `new${seed}-${step}`;
          a.insertBefore(p, ps[Math.floor(random() * (ps.length - 1))] ?? null);
        }
        await tick();
        // B: type a unique word into one of the last two paragraphs.
        const target = b.querySelectorAll('p')[b.querySelectorAll('p').length - 1 - Math.floor(random() * 2)];
        const w = `[${seed}.${step}]`;
        typedWords.push(w);
        (target.firstChild as Text).appendData(w);
        await tick();
      }
      exchange(docA, docB);
      await tick();

      expect(a.innerHTML, `seed ${seed}`).toBe(b.innerHTML);
      const text = a.textContent ?? '';
      for (const w of typedWords) expect(text.split(w).length - 1, `seed ${seed} ${w}`).toBe(1);
      const last = Array.from(a.querySelectorAll('p')).slice(-2).map((p) => p.textContent ?? '');
      expect(last[0].startsWith('delta'), `seed ${seed}`).toBe(true);
      expect(last[1].startsWith('epsilon'), `seed ${seed}`).toBe(true);
      cleanups.splice(0).forEach((cleanup) => cleanup());
      document.body.innerHTML = '';
    }
  }, FUZZ_TIMEOUT);

  it('Enter, block type changes, new list items, indenting and outdenting on one side, formatting and typing on the other (500 runs)', async () => {
    for (let seed = 3000; seed < 3500; seed++) {
      const random = rng(seed);
      const { a, b, docA, docB } = await pair(START);
      const words: string[] = [];
      const steps = 1 + Math.floor(random() * 5);
      for (let step = 0; step < steps; step++) {
        randomStructure(a, random);
        await tick();
        if (random() < 0.5) {
          randomFormat(b, random);
        } else {
          const nodes = textNodes(b);
          const node = nodes[Math.floor(random() * nodes.length)];
          const w = `{${seed}.${step}}`;
          words.push(w);
          let at = Math.floor(random() * (node.data.length + 1));
          // Not inside a word typed earlier: the check below looks for each word whole.
          if (node.data.lastIndexOf('{', at - 1) > node.data.lastIndexOf('}', at - 1)) at = node.data.indexOf('}', at) + 1;
          node.insertData(at, w);
        }
        await tick();
      }
      exchange(docA, docB);
      await tick();

      expect(a.innerHTML, `seed ${seed}`).toBe(b.innerHTML);
      const text = a.textContent ?? '';
      for (const w of words) expect(text.split(w).length - 1, `seed ${seed} ${w}`).toBe(1);
      expect(a.querySelector(BLOCK_INSIDE_MARK), `seed ${seed}`).toBeNull();
      cleanups.splice(0).forEach((cleanup) => cleanup());
      document.body.innerHTML = '';
    }
  }, FUZZ_TIMEOUT);
});

describe('edits that meet exactly at the edge of new formatting (a tie Yjs settles by client id)', () => {
  for (const ids of [[1, 2], [2, 1]] as Array<[number, number]>) {
    it(`typing right before a word being bolded converges with the text intact (client ids ${ids})`, async () => {
      const { a, b, docA, docB } = await pair('<p>The fox ran.</p>', ids);
      const range = document.createRange();
      const text = a.firstChild!.firstChild as Text;
      range.setStart(text, 4);
      range.setEnd(text, 7);
      range.surroundContents(document.createElement('b'));
      (b.firstChild!.firstChild as Text).insertData(4, 'red ');
      await tick();
      exchange(docA, docB);
      await tick();

      expect(a.innerHTML).toBe(b.innerHTML);
      expect(a.textContent).toBe('The red fox ran.');
      expect(a.querySelector('b')?.textContent).toMatch(/^(red )?fox$/);
    });

    it(`a list indented where formatting ends never puts the list inside the formatting (client ids ${ids})`, async () => {
      const { a, b, docA, docB } = await pair('<ul><li>parent</li><li>child</li></ul>', ids);
      const items = a.querySelectorAll('li');
      const nested = document.createElement('ul');
      items[0].appendChild(nested);
      nested.appendChild(items[1]);
      const range = document.createRange();
      range.selectNodeContents(b.querySelector('li')!);
      range.surroundContents(document.createElement('b'));
      await tick();
      exchange(docA, docB);
      await tick();

      expect(a.innerHTML).toBe(b.innerHTML);
      expect(a.innerHTML).toBe('<ul><li><b>parent</b><ul><li>child</li></ul></li></ul>');
    });
  }
});
