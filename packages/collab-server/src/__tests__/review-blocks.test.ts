// @vitest-environment jsdom
// The gate reads a long document block by block and keeps each block's reading until it changes. These check that
// the pieces always add up to the same review as reading the whole document at once.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { UpdateGate } from '../gate';
import { readBlock, reviewBlocks, reviewFragment, type FragmentReview } from '../review';
import { FRAGMENT, del, edit, ins } from './helpers';

/** A small, repeatable random source. */
function random(seed: number) {
  let state = seed >>> 0 || 1;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2 ** 32;
  };
  return { next, pick: <T>(items: T[]): T => items[Math.floor(next() * items.length)], chance: (p: number) => next() < p };
}

const AUTHORS = ['Ann', 'Ben', 'Rita'];
const WORDS = ['quick', 'brown', 'fox', 'jumps', 'over', 'lazy', 'dog', 'again'];
const escape = (html: string) => html.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const meta = (author: string, group?: string) =>
  `contenteditable="false" data-track-author="${author}" data-track-time="2026-12-22T10:00:00.000Z"${group ? ` data-track-group="${group}"` : ''}`;

function inline(r: ReturnType<typeof random>, groups: string[]): string {
  const parts: string[] = [];
  const count = 1 + Math.floor(r.next() * 5);
  for (let i = 0; i < count; i++) {
    const word = `${r.pick(WORDS)} `;
    const roll = r.next();
    if (roll < 0.35) parts.push(word);
    else if (roll < 0.45) parts.push(`<b>${word}</b>`);
    else if (roll < 0.52) parts.push(`<i>${word}</i>`);
    else if (roll < 0.64) parts.push(ins(r.pick(AUTHORS), word));
    else if (roll < 0.76) parts.push(del(r.pick(AUTHORS), word));
    else if (roll < 0.84) parts.push(`<span class="rte-comment-anchor" id="c${Math.floor(r.next() * 4)}">${word}</span>`);
    else {
      const group = r.chance(0.5) && groups.length ? r.pick(groups) : `f${Math.floor(r.next() * 1000)}`;
      groups.push(group);
      parts.push(`<span class="rte-track-format" data-track-change="format" data-track-before="${escape(word)}" ${meta(r.pick(AUTHORS), group)}><b>${word}</b></span>`);
    }
  }
  return parts.join('');
}

function documentHtml(seed: number): string {
  const r = random(seed);
  const groups: string[] = [];
  const blocks: string[] = [];
  const count = 2 + Math.floor(r.next() * 9);
  for (let i = 0; i < count; i++) {
    const roll = r.next();
    const split = i > 0 && r.chance(0.15) ? `<span class="rte-track-para" data-track-change="split" ${meta(r.pick(AUTHORS))}></span>` : '';
    const join = r.chance(0.1) ? `<span class="rte-track-para" data-track-change="join" ${meta(r.pick(AUTHORS))}></span>` : '';
    if (roll < 0.45) blocks.push(`<p>${split}${inline(r, groups)}${join}</p>`);
    else if (roll < 0.55) blocks.push(`<h2>${inline(r, groups)}</h2>`);
    else if (roll < 0.65) blocks.push(`<ul><li>${inline(r, groups)}</li><li>${inline(r, groups)}</li></ul>`);
    else if (roll < 0.72) blocks.push(`<blockquote><p>${inline(r, groups)}</p></blockquote>`);
    else if (roll < 0.82) {
      // A paragraph made a heading, sometimes with a second block in the same change.
      const group = `b${i}`;
      const text = inline(r, groups);
      blocks.push(`<h2 class="rte-track-block" data-track-change="block" data-track-before="${escape(`<p>${text}</p>`)}" ${meta(r.pick(AUTHORS), group)}>${text}</h2>`);
      if (r.chance(0.4)) blocks.push(`<h2 class="rte-track-block" data-track-change="block" ${meta(r.pick(AUTHORS), group)}>${inline(r, groups)}</h2>`);
    } else if (roll < 0.88) {
      blocks.push(`<p class="rte-track-block" data-track-change="block-delete" ${meta(r.pick(AUTHORS), `d${i}`)}>${inline(r, groups)}</p>`);
    } else if (roll < 0.94) blocks.push(`stray ${r.pick(WORDS)} `);
    else blocks.push(`<p>${inline(r, groups)}</p><br>`);
  }
  return blocks.join('');
}

function byBlocks(doc: Y.Doc, me: string): FragmentReview {
  const children = doc.getXmlFragment(FRAGMENT).toArray().filter((c): c is Y.XmlElement | Y.XmlText => c instanceof Y.XmlElement || c instanceof Y.XmlText);
  return reviewBlocks(children.map(readBlock), me);
}

const plain = (review: FragmentReview) => ({
  base: review.base,
  others: [...review.suggestions.others].sort(),
  anchors: [...review.suggestions.anchors].sort()
});

describe('reading a document block by block', () => {
  it('gives the same review as reading it whole, for 300 random documents', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const doc = new Y.Doc();
      edit(doc, documentHtml(seed));
      for (const me of AUTHORS) {
        expect(plain(byBlocks(doc, me)), `seed ${seed}, ${me}`).toEqual(plain(reviewFragment(doc.getXmlFragment(FRAGMENT), me)));
      }
    }
  });

  it('keeps each block reading only while the block is unchanged', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const server = new Y.Doc();
      const gate = new UpdateGate(server);
      const internal = gate as unknown as { reviewNow(doc: Y.Doc, me: string): FragmentReview; shadow: Y.Doc };
      edit(server, documentHtml(seed));
      internal.reviewNow(internal.shadow, 'Rita'); // fills the readings
      for (let step = 1; step <= 6; step++) {
        // An editor's change somewhere in the document: some blocks change, the rest keep their readings.
        edit(server, documentHtml(seed * 100 + step));
        for (const me of AUTHORS) {
          const cached = internal.reviewNow(internal.shadow, me);
          expect(plain(cached), `seed ${seed}, step ${step}, ${me}`).toEqual(plain(reviewFragment(server.getXmlFragment(FRAGMENT), me)));
        }
      }
    }
  });
});
