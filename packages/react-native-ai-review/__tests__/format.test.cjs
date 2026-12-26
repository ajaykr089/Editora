// Formatting: what the model gets, what its answer turns into, and what that does to the HTML.
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');
const { AIReviewSession } = require(join(__dirname, '../dist/cjs/core.js'));

async function review(html, answer, options = {}) {
  const asked = [];
  const provider = { id: 'test', async *stream(request) { asked.push(request); yield typeof answer === 'function' ? answer(request) : answer; request.onComplete(); } };
  const session = new AIReviewSession({ html, provider, instruction: 'x', formatting: true, ...options });
  await session.start();
  assert.equal(session.getSnapshot().error, undefined, String(session.getSnapshot().error?.message));
  return Object.assign(session, { asked });
}
async function accepted(html, answer) {
  const session = await review(html, answer);
  session.acceptAll();
  return session.toHTML();
}
const sent = (session) => session.asked[0].prompt.match(/<text>\n([^]*)\n<\/text>/)[1];

test('the model gets the text with light marks, and the same back changes nothing', async () => {
  const html = '<h2>A <b>plan</b></h2><p>Some <strong>bold <em>both</em></strong> 5 * 3 *text.</p><ul><li>one</li></ul><ol><li># two</li></ol><blockquote><p>said</p></blockquote><p>- no list<br><br>1. more</p><table><tr><td>cell <i>x</i></td></tr></table>';
  const session = await review(html, (request) => request.prompt.match(/<text>\n([^]*)\n<\/text>/)[1]);
  assert.equal(sent(session), '## A plan\n\nSome **bold** ***both*** 5 \\* 3 \\*text.\n\n- one\n\n1. \\# two\n\n> said\n\n\\- no list\n\n\\1. more\n\ncell *x*');
  assert.deepEqual(session.getSnapshot().changes, []);
  assert.equal(session.toHTML(), html);
});

test('bold and italic go on and off, also in the middle of what is there', async () => {
  assert.equal(await accepted('<p>Call Ana Lee today.</p>', 'Call **Ana Lee** today.'), '<p>Call <strong>Ana Lee</strong> today.</p>');
  assert.equal(await accepted('<p>a <b class="x">one two three</b> b</p>', 'a **one** two **three** b'), '<p>a <b class="x">one </b>two<b class="x"> three</b> b</p>');
  assert.equal(await accepted('<p><b>one <i>two three</i></b></p>', '**one** ***two*** *three*'), '<p><b>one <i>two </i></b><i>three</i></p>');
  assert.equal(await accepted('<p>a <b>b</b> c</p>', 'a b c'), '<p>a b c</p>');
  assert.equal(await accepted('<p>See <a href="/d">the docs</a> now.</p>', 'See **the docs now**.'), '<p>See <a href="/d"><strong>the docs</strong></a><strong> now</strong>.</p>');
  assert.equal(await accepted('<p>Hi <span data-mention-id="1">@Ana <u>Lee</u></span>.</p>', 'Hi **@Ana Lee**.'), '<p>Hi <strong><span data-mention-id="1">@Ana <u>Lee</u></span></strong>.</p>');
  // What a style makes bold stays: there is no tag to take away.
  assert.equal(await accepted('<p>a <span style="font-weight:bold">b</span></p>', 'a b'), '<p>a <span style="font-weight:bold">b</span></p>');
});

test('words and formatting are decided apart from each other', async () => {
  const session = await review('<p>The cat sat here.</p>', 'The **big cat slept** here.');
  const { changes } = session.getSnapshot();
  assert.deepEqual(changes.map(({ type, text, deleted, inserted }) => [type, text ?? `${deleted}>${inserted}`]), [['text', '>big '], ['bold', 'cat'], ['text', 'sat>slept']]);
  session.acceptAll();
  assert.equal(session.toHTML(), '<p>The <strong>big cat slept</strong> here.</p>');
  session.reject(changes[1].id);
  assert.equal(session.toHTML(), '<p>The big cat slept here.</p>');
  session.rejectAll();
  for (const { id } of changes) session.reject(id);
  session.accept(changes[1].id);
  assert.equal(session.toHTML(), '<p>The <strong>cat </strong>sat here.</p>');
});

test('paragraphs become headings, lists and quotes, and back', async () => {
  assert.equal(await accepted('<p id="a" class="c">Title</p><p>Text.</p>', '## Title\n\nText.'), '<h2 id="a" class="c">Title</h2><p>Text.</p>');
  assert.equal(await accepted('<p>Buy:</p>\n<p>milk</p>\n<p>eggs</p>\n<p>End.</p>', 'Buy:\n\n- milk\n- eggs\n\nEnd.'), '<p>Buy:</p>\n<ul><li>milk</li>\n<li>eggs</li></ul>\n<p>End.</p>');
  assert.equal(await accepted('<ul class="k"><li>a</li><li>b</li><li>c</li></ul>', '- a\n\n### b\n\n- c'), '<ul class="k"><li>a</li></ul><h3>b</h3><ul class="k"><li>c</li></ul>');
  assert.equal(await accepted('<ul><li>a</li><li>b</li></ul>', '1. a\n2. b'), '<ol><li>a</li><li>b</li></ol>');
  assert.equal(await accepted('<ul><li>a</li><li>b</li></ul>', 'a\n\nb'), '<p>a</p><p>b</p>');
  assert.equal(await accepted('<p>a<p>b', '# a\n\n> b'), '<h1>a</h1><blockquote><p>b</p></blockquote>');
  assert.equal(await accepted('<blockquote><p>a</p></blockquote>', 'a'), '<p>a</p>');
});

test('new paragraphs go in where they belong', async () => {
  const session = await review('<p>Cats sleep all day.</p><p>Dogs run all night.</p>', '## About cats\n\nCats sleep all day.\n\n## About dogs\n\nDogs run all night.\n\n- *Birds* & fish');
  assert.deepEqual(session.getSnapshot().changes.map(({ type, paragraph, block, inserted }) => [type, paragraph, block, inserted]), [['add', 0, 'heading2', 'About cats'], ['add', 1, 'heading2', 'About dogs'], ['add', 1, 'bullet', 'Birds & fish']]);
  session.acceptAll();
  assert.equal(session.toHTML(), '<h2>About cats</h2><p>Cats sleep all day.</p><h2>About dogs</h2><p>Dogs run all night.</p><ul><li><em>Birds</em> &amp; fish</li></ul>');
  assert.equal(await accepted('<ul><li>one apple</li><li>two pears</li></ul>', '- one apple\n- six plums\n- two pears'), '<ul><li>one apple</li><li>six plums</li><li>two pears</li></ul>');
  // In a cell of a table there is no place for one.
  const cell = await review('<table><tr><td>Cats sleep.</td></tr></table>', '## About\n\nCats sleep.');
  assert.deepEqual([cell.getSnapshot().skipped, cell.getSnapshot().changes], [1, []]);
});

test('a paragraph that becomes a list is one change, and keeps its links and mentions', async () => {
  const html = '<p style="color:red">We need <a href="/m">milk</a>, <b>eggs</b> and <span data-mention-id="1">@bread</span>.</p>';
  const session = await review(html, 'We need:\n\n- milk\n- **eggs**\n- @bread');
  const { changes, paragraphs } = session.getSnapshot();
  assert.deepEqual(changes.map(({ type, blocks }) => [type, blocks.map(({ block, text }) => `${block} ${text}`)]), [['split', ['paragraph We need:', 'bullet milk', 'bullet eggs', 'bullet @bread']]]);
  assert.equal(paragraphs[0].after.length, 4);
  assert.equal(session.toHTML(), html);
  session.acceptAll();
  assert.equal(session.toHTML(), '<p style="color:red">We need:</p><ul><li style="color:red"><a href="/m">milk</a></li><li style="color:red"><b>eggs</b></li><li style="color:red"><span data-mention-id="1">@bread</span></li></ul>');
  const mention = await review(html, 'We need milk\n\neggs and bread');
  assert.deepEqual([mention.getSnapshot().skipped, mention.getSnapshot().changes.length], [1, 0]);
});

test('checklists keep their layout, and code in an answer is text', async () => {
  const html = '<ul data-type="checklist"><li data-type="checklist-item">pay rent</li></ul>';
  const session = await review(html, 'pay <b>rent</b>');
  session.acceptAll();
  assert.equal(session.toHTML(), html.replace('rent', '&lt;b&gt;rent&lt;/b&gt;'));
});

test('random documents turn into random others, as a browser reads them', async () => {
  let seed = Number(process.env.SEED ?? 7);
  const random = (count) => (seed = (seed * 48271) % 2147483647) % count;
  const pick = (list) => list[random(list.length)];
  const WORDS = 'alpha beta gamma délta 😀 end. (x) it’s 42 naïve R&D a*b'.split(' ');
  const escape = (text) => text.replace(/&/g, '&amp;');
  const parser = new (new JSDOM('').window.DOMParser)();
  const KINDS = ['paragraph', 'heading2', 'bullet', 'number', 'quote', 'paragraph'];
  const PREFIX = { paragraph: '', heading2: '## ', bullet: '- ', number: '1. ', quote: '> ' };
  // A block is its kind and its words, each with marks: 1 bold, 2 italic.
  const newWords = (count) => Array.from({ length: count }, () => [pick(WORDS), pick([0, 0, 0, 1, 2, 3])]);
  const inline = (words) => words.map(([word, marks], index) => {
    const inner = pick([(x) => x, (x) => x, (x) => `<a href="#">${x}</a>`, (x) => `<span class="s">${x}</span>`])(escape(word));
    const text = marks === 3 ? pick([`<b><i>${inner}</i></b>`, `<em><strong>${inner}</strong></em>`]) : marks === 1 ? `<strong>${inner}</strong>` : marks === 2 ? `<i>${inner}</i>` : inner;
    return (index ? ' ' : '') + text;
  }).join('').replace(/<\/strong> <strong>/g, ' ').replace(/<\/i> <i>/g, ' ');
  const toHTML = (blocks) => {
    let out = '';
    let wrap = '';
    for (const { kind, words } of blocks) {
      const next = { bullet: 'ul', number: 'ol', quote: 'blockquote' }[kind] ?? '';
      if (next !== wrap) out += (wrap && `</${wrap}>`) + (next && `<${next}>`);
      wrap = next;
      const tag = kind === 'heading2' ? 'h2' : /bullet|number/.test(kind) ? 'li' : 'p';
      out += `<${tag}>${inline(words)}</${tag}>`;
    }
    return out + (wrap && `</${wrap}>`);
  };
  const toAnswer = (blocks) => blocks.map(({ kind, words }) => PREFIX[kind] + words.map(([word, marks]) => {
    const own = '*'.repeat((marks & 1 && kind !== 'heading2' ? 2 : 0) + (marks & 2 ? 1 : 0));
    return own + word.replace(/\*/g, '\\*') + own;
  }).join(' ')).join('\n\n');
  /** What a browser finds: each letter with its marks, in blocks. */
  const read = (html, info = html) => {
    const { body } = parser.parseFromString(html, 'text/html');
    assert.ok(body.innerHTML === html, `the tags do not match\n${info}`);
    return Array.from(body.querySelectorAll('p,h2,li')).map((node) => {
      assert.ok(!node.querySelector('p,h2,li,ul,ol,blockquote'), html);
      const parent = node.parentNode.tagName;
      const kind = node.tagName === 'H2' ? 'heading2' : parent === 'UL' ? 'bullet' : parent === 'OL' ? 'number' : parent === 'BLOCKQUOTE' ? 'quote' : 'paragraph';
      assert.equal(node.tagName === 'LI', /bullet|number/.test(kind), html);
      let letters = '';
      const walk = (at, marks) => {
        if (at.nodeType === 3) letters += Array.from(at.data.replace(/\s/g, ''), (letter) => letter + (kind === 'heading2' ? marks & 2 : marks)).join('');
        else for (const child of at.childNodes) walk(child, marks | (/^(B|STRONG)$/.test(child.tagName) ? 1 : 0) | (/^(I|EM)$/.test(child.tagName) ? 2 : 0));
      };
      walk(node, 0);
      return `${kind} ${letters}`;
    });
  };
  const expect = (blocks) => blocks.map(({ kind, words }) => `${kind} ${words.map(([word, marks]) => Array.from(word, (letter) => letter + (kind === 'heading2' ? marks & 2 : marks)).join('')).join('')}`);

  for (let round = 0; round < Number(process.env.ROUNDS ?? 400); round += 1) {
    const before = Array.from({ length: 1 + random(4) }, () => {
      const kind = pick(KINDS);
      // Bold in a heading is not told to the model.
      return { kind, words: [['go', 0], ...newWords(1 + random(6)).map(([word, marks]) => [word, kind === 'heading2' ? marks & 2 : marks])] };
    });
    const after = before.flatMap(({ kind, words }) => {
      const next = words.flatMap(([word, marks]) => (random(9) === 0 ? [] : random(9) === 0 ? [...newWords(1), [word, marks]] : [[word, random(5) === 0 ? random(4) : marks]]));
      if (!next.length) next.push(['go', 0]);
      const own = { kind: random(3) === 0 ? pick(KINDS) : kind, words: next };
      if (random(6) === 0 && next.length > 2) return [{ ...own, words: next.slice(0, 2) }, { kind: pick(KINDS), words: next.slice(2) }];
      return random(6) === 0 ? [{ kind: pick(KINDS), words: newWords(2) }, own] : [own];
    });
    const html = toHTML(before);
    read(html);
    const session = await review(html, toAnswer(after));
    const { changes } = session.getSnapshot();
    const info = `round ${round}\n${html}\n${toAnswer(after)}\n${session.toHTML()}\n`;
    assert.equal(session.toHTML(), html);
    // Any choice gives sound HTML, and the screen shows the same words.
    for (const { id } of changes) if (random(2)) session.accept(id);
    const some = session.toHTML();
    read(some, `${info}${some}`);
    const { paragraphs, changes: decided } = session.getSnapshot();
    const isOn = new Map(decided.map((change) => [change.id, change.decision === 'accepted']));
    const shown = paragraphs.flatMap(({ before: head = [], parts, after: tail = [] }) => [...head.flatMap((block) => block.parts), ...parts, ...tail.flatMap((block) => block.parts)]).filter(({ type, change }) => type === 'same' || type === 'formatted' || isOn.get(change) === (type === 'inserted'));
    const plain = (text) => text.replace(/\s/g, '');
    assert.equal(plain(parser.parseFromString(some, 'text/html').body.textContent), plain(shown.map(({ text }) => text).join('')), info + some);
    session.acceptAll();
    const all = session.toHTML();
    if (!session.getSnapshot().skipped) assert.deepEqual(read(all, `${info}${all}`), expect(after), info + all);
  }
});

test('messy documents and messy answers: the HTML stays sound and nothing gets lost', async () => {
  let seed = Number(process.env.SEED ?? 7);
  const random = (count) => (seed = (seed * 48271) % 2147483647) % count;
  const pick = (list) => list[random(list.length)];
  const word = () => pick(['alpha', 'beta', 'é&amp;è', '&lt;tag&gt;', '😀', "it's", '*', '5.', '- x', 'end.', 'x&nbsp;y']);
  const inline = (depth) => Array.from({ length: 1 + random(4) }, () => {
    const kind = random(depth ? 9 : 3);
    if (kind < 3) return `${word()} `;
    if (kind === 3) return '<br>';
    if (kind === 4) return '<img src="p.png">';
    if (kind === 5) return '<span data-mention-id="1" contenteditable="false">@Ana <b>Lee</b></span>';
    if (kind === 6) return '<!-- c --><a id="here"></a>';
    const tag = pick(['b', 'i', 'a', 'strong', 'em', 'span style="font-weight: bold"']);
    return `<${tag}>${inline(depth - 1)}</${tag.split(' ')[0]}>${pick(['', ' '])}`;
  }).join('');
  const block = (depth) => pick([
    () => `<p>${inline(2)}</p>`,
    () => `<h2 class="t">${inline(1)}</h2>`,
    () => `<div>${inline(1)}</div>`,
    () => `<blockquote>${inline(1)}</blockquote>`,
    ...(depth ? [
      () => `<ul>\n<li>${inline(1)}</li>\n<li>${inline(1)}${block(depth - 1)}</li></ul>`,
      () => `<ol start="3"><li><p>${inline(1)}</p></li><li>${inline(1)}</li></ol>`,
      () => `<blockquote>${block(depth - 1)}${block(depth - 1)}</blockquote>\n`,
      () => `<table><tbody><tr><th>${inline(1)}</th><td>${block(depth - 1)}</td></tr></tbody></table>`,
      () => `loose ${inline(1)}<hr>`,
    ] : []),
  ])();
  const mangle = (text) => text.split('\n').flatMap((line) => {
    if (!line) return [line];
    const words = line.split(' ').flatMap((part) => (random(8) === 0 ? [] : random(8) === 0 ? ['new', part] : random(8) === 0 ? [pick(['*', '**', '***']) + part + pick(['*', '**', '***', ''])] : [part]));
    if (random(5) === 0) words.unshift(pick(['##', '-', '1.', '>']));
    if (random(5) === 0) words.splice(random(words.length + 1), 0, '\n\n- ');
    return random(9) === 0 ? ['### More', '', words.join(' ')] : [words.join(' ')];
  }).join('\n');
  const parser = new (new JSDOM('').window.DOMParser)();
  const plain = (text) => text.replace(/\s/g, '');
  // In an element of its own: a browser drops spaces and comments at the very start.
  const bodyOf = (html) => parser.parseFromString(`<div>${html}</div>`, 'text/html').body.firstChild;
  for (let round = 0; round < Number(process.env.ROUNDS ?? 400); round += 1) {
    // As a browser writes it, so that a result can be compared letter by letter. One in four without its closing tags.
    let html = bodyOf(Array.from({ length: 1 + random(4) }, () => block(2)).join('')).innerHTML;
    const open = random(4) === 0;
    if (open) html = html.replace(/<\/(li|p)>/g, '');
    let answer = '';
    const provider = { id: 'test', async *stream(request) { answer = mangle(request.prompt.match(/<text>\n([^]*)\n<\/text>/)[1]); yield answer || 'x'; request.onComplete(); } };
    const session = new AIReviewSession({ html, provider, instruction: 'x', formatting: true });
    if (!session.getSnapshot().paragraphs.length) continue;
    await session.start();
    assert.equal(session.toHTML(), html);
    for (const { id } of session.getSnapshot().changes) if (random(3)) session.accept(id);
    const result = session.toHTML();
    const info = `round ${round}\n${html}\n---\n${answer}\n---\n${result}`;
    const body = bodyOf(result);
    if (!open && body.innerHTML !== result) {
      const at = Array.from(result).findIndex((letter, index) => Array.from(body.innerHTML)[index] !== letter);
      assert.fail(`the tags do not match\n${Array.from(result).slice(Math.max(0, at - 160), at + 80).join('')}\nis read as\n${Array.from(body.innerHTML).slice(Math.max(0, at - 160), at + 80).join('')}\n${info}`);
    }
    assert.equal(result.split('<img').length, html.split('<img').length, info);
    assert.ok(result.split('id="here"').length <= html.split('id="here"').length, info);
    const { paragraphs, changes } = session.getSnapshot();
    const isOn = new Map(changes.map((change) => [change.id, change.decision === 'accepted']));
    const shown = paragraphs.flatMap(({ before = [], parts, after = [] }) => [...before.flatMap((one) => one.parts), ...parts, ...after.flatMap((one) => one.parts)]).filter(({ type, change }) => type === 'same' || type === 'formatted' || isOn.get(change) === (type === 'inserted'));
    // Paragraphs without a letter are not read, so only letters count.
    const letters = (text) => plain(text).replace(/[^\p{L}]/gu, '');
    assert.equal(letters(body.textContent), letters(shown.map(({ text }) => text).join('')), info);
  }
});
