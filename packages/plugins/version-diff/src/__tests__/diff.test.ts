import { describe, expect, it } from 'vitest';
import { compareBlocks, type DiffOptions } from '../diff';
import { readBlocks } from '../model';

const OPTIONS: DiffOptions = { mode: 'word', maxTokens: 1200, maxMatrixSize: 1_000_000 };

function compare(before: string, after: string, options: Partial<DiffOptions> & { ignoreWhitespace?: boolean } = {}) {
  const read = (html: string) => readBlocks(html, { ignoreWhitespace: options.ignoreWhitespace ?? true });
  const result = compareBlocks(read(before), read(after), { ...OPTIONS, ...options });
  /** Everything reported, in one readable list. */
  const report = result.items.flatMap((item) => {
    const text = (type: string) => item.parts.filter((part) => part.type === type).map((part) => part.tokens.map((token) => token.text).join(''));
    if (item.type === 'added' || item.type === 'removed') return [`${item.type} ${item.block.kind}: ${[...text('insert'), ...text('delete')].join('')}`];
    return [
      ...item.notes,
      ...item.parts.flatMap((part) => {
        const own = part.tokens.map((token) => token.text).join('');
        if (part.type === 'equal') return [];
        return part.type === 'format' ? part.notes!.map((note) => `${own}: ${note}`) : [`${part.type === 'insert' ? '+' : '-'}${own}`];
      }),
    ];
  });
  return { ...result, report };
}

describe('what counts as a change', () => {
  it.each<[string, string, string, string[]]>([
    ['a word', '<p>The quick fox</p>', '<p>The slow fox</p>', ['-quick', '+slow']],
    ['two words in a row', '<p>The quick brown fox</p>', '<p>The slow red fox</p>', ['-quick brown', '+slow red']],
    ['punctuation', '<p>Yes, now</p>', '<p>Yes. now</p>', ['-,', '+.']],
    ['bold', '<p>Pay in 30 days</p>', '<p>Pay in <strong>30 days</strong></p>', ['30 days: Bold added']],
    ['bold taken away', '<p>Pay <b>now</b></p>', '<p>Pay now</p>', ['now: Bold removed']],
    ['a link target', '<p>See <a href="https://a.test">terms</a></p>', '<p>See <a href="https://b.test">terms</a></p>', ['terms: Link changed from https://a.test to https://b.test']],
    ['a link added', '<p>See terms</p>', '<p>See <a href="/t">terms</a></p>', ['terms: Link added: /t']],
    ['text color', '<p>red</p>', '<p><span style="color: rgb(255, 0, 0)">red</span></p>', ['red: Text color added: rgb(255, 0, 0)']],
    ['heading level', '<h2>Title</h2>', '<h3>Title</h3>', ['Heading 2 changed to heading 3']],
    ['paragraph to quote', '<p>Words</p>', '<blockquote><p>Words</p></blockquote>', ['Inside added: quotation']],
    ['alignment', '<p>Words</p>', '<p style="text-align: center">Words</p>', ['Alignment added: center']],
    ['list type', '<ul><li>One</li></ul>', '<ol><li>One</li></ol>', ['Bulleted list item changed to numbered list item']],
    ['list level', '<ul><li>One</li><li>Two</li></ul>', '<ul><li>One<ul><li>Two</li></ul></li></ul>', ['List level added: 2']],
    ['a ticked item', '<ul><li data-type="checklist-item" data-checked="false">Do</li></ul>', '<ul><li data-type="checklist-item" data-checked="true">Do</li></ul>', ['Checked changed from no to yes']],
    ['a paragraph added', '<p>One</p>', '<p>One</p><p>Two</p>', ['added Paragraph: Two']],
    ['a paragraph removed', '<p>One</p><p>Two</p>', '<p>Two</p>', ['removed Paragraph: One']],
    ['a picture added', '<p>One</p>', '<p>One</p><img src="/a.png" alt="A">', ['added Paragraph: Image']],
    ['alternative text', '<p>x <img src="/a.png" alt="A"></p>', '<p>x <img src="/a.png" alt="B"></p>', ['Image: Alternative text changed from A to B']],
    ['a picture replaced', '<p>One two <img src="/a.png"></p>', '<p>One two <img src="/b.png"></p>', ['-Image', '+Image']],
    ['an embedded page', '<p>One</p>', '<p>One</p><iframe src="https://v.test"></iframe>', ['added Paragraph: Embedded page']],
    ['a line', '<p>One</p>', '<p>One</p><hr>', ['added Horizontal line: Horizontal line']],
    ['a cell', '<table><tr><td>A</td><td>10</td></tr></table>', '<table><tr><td>A</td><td>12</td></tr></table>', ['-10', '+12']],
    ['a merged cell', '<table><tr><td>A</td></tr></table>', '<table><tr><td colspan="2">A</td></tr></table>', [': Column span added: 2']],
    ['a row added', '<table><tr><td>A</td></tr></table>', '<table><tr><td>A</td></tr><tr><td>B</td></tr></table>', ['added Table row: B']],
    ['a class', '<p>One</p>', '<p class="note">One</p>', ['Attributes added: class note']],
    ['a line break', '<p>One two</p>', '<p>One<br>two</p>', ['- ', '+\n']],
    ['code', '<pre>a  b</pre>', '<pre>a b</pre>', ['-  ', '+ ']],
    ['a box around it', '<p>One</p>', '<div class="callout"><p>One</p></div>', ['Attributes added: class callout', 'Inside added: box']],
  ])('%s', (_name, before, after, report) => {
    expect(compare(before, after).report).toEqual(report);
    expect(compare(before, before).changes).toBe(0);
    expect(compare(after, after).changes).toBe(0);
    expect(compare(after, before).changes).toBeGreaterThan(0);
  });

  it.each([
    ['tags that mean the same', '<p><b>a</b> <i>b</i></p>', '<p><strong>a</strong> <em>b</em></p>'],
    ['bold as a style', '<p><b>a</b></p>', '<p><span style="font-weight: 700">a</span></p>'],
    ['how the HTML is laid out', '<ul><li>a</li><li>b</li></ul>', '<ul>\n  <li>a</li>\n  <li><p>b</p></li>\n</ul>'],
    ['extra spaces and empty paragraphs', '<p>a b</p>', '<p>a&nbsp; b </p><p><br></p>'],
    ['the wrapper a table gets when it is clicked', '<table><tr><td>a</td></tr></table>', '<div class="rte-table-wrapper"><table><tbody><tr><td>a</td></tr></tbody></table></div>'],
    ['comment anchors and editing state', '<p>a b</p>', '<p>a <span class="rte-comment" data-comment-id="1">b</span></p>'],
  ])('leaves out %s', (_name, before, after) => {
    expect(compare(before, after).report).toEqual([]);
  });

  it('counts spaces and empty paragraphs when asked to', () => {
    expect(compare('<p>a b</p>', '<p>a&nbsp;b</p>', { ignoreWhitespace: false }).changes).toBe(1);
    expect(compare('<p>a</p>', '<p>a</p><p><br></p>', { ignoreWhitespace: false }).report).toEqual(['added Paragraph: ']);
  });
});

describe('lining documents up', () => {
  it('shows a reworded paragraph as one, and an unrelated one as removed and added', () => {
    expect(compare('<p>Payment is due in thirty days.</p>', '<p>Payment is due in ten days.</p>').report).toEqual(['-thirty', '+ten']);
    expect(compare('<p>Alpha beta gamma</p>', '<p>One two three</p>').report).toEqual(['removed Paragraph: Alpha beta gamma', 'added Paragraph: One two three']);
  });

  it('compares whole paragraphs in line mode, and still sees formatting', () => {
    expect(compare('<p>The quick fox</p><p>x y</p>', '<p>The slow fox</p><p>x <b>y</b></p>', { mode: 'line' }).report).toEqual(['-The quick fox', '+The slow fox', 'y: Bold added']);
  });

  it('counts words', () => {
    expect(compare('<p>The quick, brown fox</p>', '<p>The slow fox jumps far</p>')).toMatchObject({ wordsRemoved: 2, wordsAdded: 3 });
  });

  it('is quick on a long document with many changes, without giving up on words', () => {
    const paragraph = (index: number, word: string) => `<p>Paragraph ${index} says that ${word} is due on the last day of the month.</p>`;
    const before = Array.from({ length: 3000 }, (_, index) => paragraph(index, 'payment')).join('');
    const after = Array.from({ length: 3000 }, (_, index) => paragraph(index, index % 100 === 5 ? 'delivery' : 'payment')).join('');
    const start = performance.now();
    const result = compare(before, after);
    expect(result.changes).toBe(30);
    expect(result.simplified).toBe(false);
    expect(performance.now() - start).toBeLessThan(8000);
  });

  it('says when a part was too long to compare word by word', () => {
    const long = (word: string) => `<p>${Array.from({ length: 300 }, (_, index) => `${word}${index % 7} same`).join(' ')}</p>`;
    const result = compare(long('a'), long('b'), { maxTokens: 200 });
    expect(result.simplified).toBe(true);
    expect(result.changes).toBe(1);
  });

  it('never loses or invents text, whatever the change', () => {
    const words = ['one', 'two', 'three', 'four', 'five'];
    let seed = 7;
    const random = (limit: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % limit;
    const document = () =>
      Array.from({ length: 1 + random(6) }, () => {
        const text = Array.from({ length: random(7) }, () => (random(4) ? words[random(5)] : `<b>${words[random(5)]}</b>`)).join(' ');
        return [`<p>${text}</p>`, `<h2>${text}</h2>`, `<ul><li>${text}</li></ul>`, `<table><tr><td>${text}</td><td>x</td></tr></table>`][random(4)];
      }).join('');
    const textOf = (html: string) => readBlocks(html, { ignoreWhitespace: true }).map((block) => block.tokens.map((token) => token.key).join('')).join('|');
    for (let round = 0; round < 400; round++) {
      const before = document();
      const after = document();
      const { items, changes } = compare(before, after);
      const side = (left: boolean) =>
        items
          .filter((item) => item.type !== (left ? 'added' : 'removed'))
          .map((item) => item.parts.filter((part) => part.type !== (left ? 'insert' : 'delete')).flatMap((part) => part.tokens.map((token) => token.key)).join(''))
          .join('|');
      expect(side(true)).toBe(textOf(before));
      expect(side(false)).toBe(textOf(after));
      const model = (html: string) => JSON.stringify(readBlocks(html, { ignoreWhitespace: true }));
      expect(changes === 0, `${before} -> ${after}`).toBe(model(before) === model(after));
    }
  });
});
