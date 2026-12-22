// The starting document every load-test room gets, written the way the collaboration plugin stores it.
import * as Y from 'yjs';

export const FRAGMENT = 'editora-content';
const SENTENCE = 'The quick brown fox jumps over the lazy dog while the editors keep on writing. ';

/** Writes the starting document: `paragraphs` blocks, a heading every tenth, some bold. */
export function seed(doc, paragraphs) {
  const fragment = doc.getXmlFragment(FRAGMENT);
  doc.transact(() => {
    for (let i = 0; i < paragraphs; i++) {
      const block = new Y.XmlElement(i % 10 === 0 ? 'h2' : 'p');
      const text = new Y.XmlText();
      block.insert(0, [text]);
      fragment.push([block]);
      text.insert(0, SENTENCE.repeat(i % 10 === 0 ? 1 : 3));
      text.format(4, 5, { b: {} });
    }
  });
}

/** How many characters the starting document holds. */
export function seedLength(paragraphs) {
  const doc = new Y.Doc();
  seed(doc, paragraphs);
  let length = 0;
  doc.getXmlFragment(FRAGMENT).toArray().forEach((block) => block.toArray().forEach((text) => (length += text.length)));
  doc.destroy();
  return length;
}
