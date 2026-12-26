// Lists, checkboxes, headings and quotes on a line of their own, as people make them: every button, on every kind of
// empty line, typed by key and by a phone keyboard (which composes words), with suggestions and without. What is typed
// has to be beside its bullet or box, and all of it can be taken back.
// Usage: node scripts/check-blocks.mjs <path to playwright-core> [part of a name], after `npm run build:page`.
import { open, playwright } from './open-page.mjs';

const only = process.argv[3];
const browsers = Object.fromEntries(await Promise.all(['chromium', 'webkit'].map(async (name) => [name, await playwright[name].launch()])));
const TRACKED = { trackChanges: { author: 'You', enabled: true } };
const DELETED = '<span class="rte-track-delete" data-track-change="delete" data-track-author="You" data-track-time="2026-12-20T09:30:00.000Z">es</span>';

/** The document, the text the caret is behind, and the keys that lead to the empty line. */
const LINES = {
  'an empty document': ['', null, []],
  'a new line': ['<p>Above</p>', 'Above', ['Enter']],
  'a line after a list': ['<ul><li>Bold</li><li>Track</li></ul>', 'Track', ['Enter', 'Enter']],
  'a line after a deletion in a list': [`<ul><li>Bold</li><li>Track chang${DELETED}</li></ul>`, 'es', ['Enter', 'Enter']],
  'a line in between': ['<p>Above</p><p>Below</p>', 'Above', ['Enter']],
  'an old empty line': ['<p>Above</p><p><br></p><p>Below</p>', '', []],
  'a line between two lists': ['<ul><li>Bold</li></ul><p><br></p><ul><li>Track</li></ul>', '', []],
  'a line after a heading': ['<h2>Title</h2>', 'Title', ['Enter']],
};
const KINDS = { checklist: 'check', bulletList: 'ul', orderedList: 'ol', heading2: 'h2', blockquote: 'quote p', heading3: 'h3', alignCenter: 'p', bold: 'p', none: 'p' };
const LISTS = ['checklist', 'bulletList', 'orderedList'];

/** What there is on each line, without what is suggested to be deleted: `ul:one|p:two`. ` DOWN` when it is not on the first line. */
const lines = (e) =>
  e.page.evaluate(() => {
    const isDeleted = (node) => !!node.parentElement.closest('[data-track-change="delete"]');
    return [...document.querySelectorAll('.editora-content :is(p, h2, h3, li)')]
      .filter((block) => !block.querySelector('p, h2, h3, li'))
      .map((block) => {
        const texts = [];
        const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) if (!isDeleted(walker.currentNode)) texts.push(walker.currentNode);
        const item = block.closest('li');
        const kind = item ? (item.dataset.type === 'checklist-item' ? 'check' : item.parentElement.localName) : `${block.closest('blockquote') ? 'quote ' : ''}${block.localName}`;
        const first = texts.find(({ data }) => data.replace(/[\u200b\ufeff]/g, ''));
        const range = document.createRange();
        if (first) range.selectNodeContents(first);
        const down = first ? range.getClientRects()[0].top - (item ?? block).getBoundingClientRect().top : 0;
        const text = texts.map(({ data }) => data).join('').replace(/[\u200b\ufeff]/g, '').replace(/\u00a0/g, ' ');
        return `${kind}:${text}${down > 22 ? ' DOWN' : ''}`;
      })
      .join('|');
  });
const words = (html) =>
  html.replace(/<span[^>]*data-track-change="delete"[^>]*>.*?<\/span>/g, '').replace(/ (data-track|content|class|style)[^=]*="[^"]*"/g, '').replace(/<\/?span>/g, '').replace(/&nbsp;/g, ' ');

async function start(browser, html, tracked, composes) {
  const e = await open(browsers[browser], { html, ...(tracked && TRACKED) });
  const pause = () => e.page.waitForTimeout(50);
  return Object.assign(e, {
    key: async (name) => (await e.page.keyboard.press(name), pause()),
    write: async (text) => {
      if (!composes) return e.page.keyboard.type(text);
      const keyboard = await e.page.context().newCDPSession(e.page);
      for (let i = 1; i <= text.length; i += 1) await keyboard.send('Input.imeSetComposition', { text: text.slice(0, i), selectionStart: i, selectionEnd: i });
      await keyboard.send('Input.insertText', { text });
    },
    settled: () => e.page.waitForTimeout(80),
  });
}

/** Rejected, the document is as it was. Accepted, it has the same lines and no marks. */
async function decided(e, browser, before, now, problems) {
  const other = await open(browsers[browser], { html: await e.html(), ...TRACKED });
  await other.run('rejectAllChanges');
  const rejected = await other.html();
  await other.close();
  if (rejected !== before.replace(DELETED, 'es') && (before || rejected.replace(/<[^>]*>/g, '').trim())) problems.push(`rejected: ${rejected}`);
  await e.run('acceptAllChanges');
  const html = await e.html();
  if ((await lines(e)) !== now || /data-track/.test(html)) problems.push(`accepted: ${html}`);
}

async function makes([browser, tracked, composes], line, command) {
  const [html, text, keys] = LINES[line];
  const e = await start(browser, html, tracked, composes);
  const problems = [];
  if (text) await e.cell(text, 99);
  else
    await e.page.evaluate(() => {
      const content = document.querySelector('.editora-content');
      content.focus();
      if (content.children[1]) document.getSelection().collapse(content.children[1], 0);
    });
  for (const key of keys) await e.key(key);
  if (command !== 'none') await e.run(command);
  await e.write('Jhsv');
  await e.page.keyboard.type(' ');
  await e.write('jeine');
  await e.settled();
  const now = await lines(e);
  const all = now.split('|');
  const count = { 'an empty document': 1, 'a line in between': 3, 'an old empty line': 3, 'a new line': 2, 'a line after a heading': 2 }[line] ?? 3;
  if (all.length !== count || all.filter((one) => one === `${KINDS[command]}:Jhsv jeine`).length !== 1) problems.push(`has ${now}`);
  if (tracked) await decided(e, browser, html, now, problems);
  problems.push(...e.errors);
  await e.close();
  return problems;
}

const other = (command) => (command === 'checklist' ? 'bulletList' : 'checklist');
/** What is done after one item was written, and the lines there are then, between the two there were. */
const NEXT = {
  'a second item': async (e, k) => (await e.key('Enter'), await e.write('two'), `${k}:one|${k}:two`),
  'a second item, by a keyboard that presses no key': async (e, k) => {
    await e.page.evaluate(() => {
      const event = new InputEvent('beforeinput', { inputType: 'insertParagraph', bubbles: true, cancelable: true });
      if (document.querySelector('.editora-content').dispatchEvent(event)) document.execCommand('insertParagraph');
    });
    await e.settled();
    await e.write('two');
    return `${k}:one|${k}:two`;
  },
  'out of the list with Return': async (e, k) => (await e.key('Enter'), await e.key('Enter'), await e.write('out'), `${k}:one|p:out`),
  'out of the list with Backspace': async (e, k) => (await e.key('Enter'), await e.key('Backspace'), await e.write('out'), `${k}:one|p:out`),
  'the button again': async (e, k, command) => (await e.run(command), await e.write('Z'), 'p:oneZ'),
  'the button of another list': async (e, k, command) => (await e.run(other(command)), await e.write('Z'), `${KINDS[other(command)]}:oneZ`),
  'Return inside a word': async (e, k) => (await e.key('ArrowLeft'), await e.key('Enter'), `${k}:on|${k}:e`),
  'Undo of everything, and Redo': async (e, k, command, before, problems) => {
    await e.key('Enter');
    await e.write('two');
    await e.settled();
    const full = words(await e.html());
    let steps = 0;
    for (let last = ''; steps < 30; steps += 1) {
      last = await e.html();
      await e.run('undo');
      if ((await e.html()) === last) break;
    }
    if ((await e.html()) !== before) problems.push(`after ${steps} times Undo: ${await e.html()}`);
    for (let i = 0; i < steps; i += 1) await e.run('redo');
    if (words(await e.html()) !== full) problems.push(`after Redo: ${words(await e.html())}`);
    return `${k}:one|${k}:two`;
  },
};

async function goesOn([browser, tracked, composes], next, command) {
  const before = '<p>Above</p><p>Below</p>';
  const e = await start(browser, before, tracked, composes);
  const problems = [];
  await e.cell('Above', 99);
  await e.key('Enter');
  await e.run(command);
  await e.write('one');
  await e.settled();
  const wanted = `p:Above|${await NEXT[next](e, KINDS[command], command, before, problems)}|p:Below`;
  await e.settled();
  const now = await lines(e);
  if (now !== wanted) problems.push(`has ${now}, not ${wanted}`);
  if (tracked) await decided(e, browser, before, now, problems);
  problems.push(...e.errors);
  await e.close();
  return problems;
}

/** Gboard sends a word, what was taken off or put on it, and the Return after it as one text. */
async function endsLine([browser, tracked], [before, at, wanted, rejected = before], [text, word, quick]) {
  const e = await start(browser, before, tracked, true);
  const problems = [];
  await e.cell('Track changes', 99);
  const keyboard = await e.page.context().newCDPSession(e.page);
  const compose = (value, more) => keyboard.send('Input.imeSetComposition', { text: value, selectionStart: value.length, selectionEnd: value.length, ...more });
  await compose('changes', { replacementStart: at, replacementEnd: at + 7 });
  await compose('chang');
  await compose(text);
  if (quick) {
    // A slow phone gets to the next letters before it is done with Return.
    const busy = e.page.evaluate(() => new Promise((done) => setTimeout(() => {
      const end = performance.now() + 250;
      while (performance.now() < end);
      done();
    })));
    await e.page.waitForTimeout(60);
    await Promise.all([keyboard.send('Input.insertText', { text: `${text}\n` }), ...[...word].map((_, i) => compose(word.slice(0, i + 1))), keyboard.send('Input.insertText', { text: word }), busy]);
  } else {
    await keyboard.send('Input.insertText', { text: `${text}\n` });
    await e.settled();
    await e.write(word);
  }
  await e.settled();
  const now = await lines(e);
  if (now !== wanted.replace('@', `Track ${text}`).replace('#', word)) problems.push(`has ${now}`);
  if (tracked) await decided(e, browser, rejected, now, problems);
  problems.push(...e.errors);
  await e.close();
  return problems;
}
const ITEM = '<li data-type="checklist-item" data-checked="false"><p>Track changes</p></li>';
const ENDS = {
  'a list': ['<ul><li>Track changes</li><li>Next</li></ul>', 6, 'ul:@|ul:#|ul:Next'],
  'a paragraph': ['<p>Track changes</p><p>Next</p>', 6, 'p:@|p:#|p:Next'],
  'a checklist': [`<ul data-type="checklist">${ITEM}</ul>`, 6, 'check:@|check:#'],
  'a heading': ['<h2>Track changes</h2>', 6, 'h2:@|p:#'],
};

const ways = [];
for (const [browser, composes] of [['chromium', true], ['chromium', false], ['webkit', false]]) for (const tracked of [true, false]) ways.push([browser, tracked, composes]);
const checks = [];
for (const way of ways) {
  const where = `${way[0]}, ${way[1] ? 'suggesting' : 'editing'}, ${way[2] ? 'composed' : 'by key'}`;
  for (const command of Object.keys(KINDS)) for (const line of Object.keys(LINES)) checks.push([`${command} on ${line} (${where})`, () => makes(way, line, command)]);
  for (const command of LISTS) for (const next of Object.keys(NEXT)) checks.push([`${command}, then ${next} (${where})`, () => goesOn(way, next, command)]);
}

for (const tracked of [true, false])
  for (const [name, line] of Object.entries(ENDS))
    for (const text of ['chang', 'changed'])
      for (const quick of [false, true])
        checks.push([`Return behind "${text}"${quick ? ' and quickly on' : ''} in ${name} (chromium, ${tracked ? 'suggesting' : 'editing'}, composed)`, () => endsLine(['chromium', tracked], line, [text, 'new', quick])]);

for (const way of ways.filter(([, tracked]) => tracked))
  for (const key of ['Enter', 'Backspace'])
    checks.push([`a list that a new line left with ${key} is not shown as changed (${way[0]}, ${way[2] ? 'composed' : 'by key'})`, async () => {
      const before = '<ul><li>One</li></ul><p>Next</p>';
      const e = await start(way[0], before, true, way[2]);
      await e.cell('One', 99);
      await e.key('Enter');
      await e.key(key);
      await e.write('out');
      await e.settled();
      const problems = (await e.html()).startsWith('<ul><li>One</li></ul><p>') ? [] : [await e.html()];
      await decided(e, way[0], before, await lines(e), problems);
      await e.close();
      return problems;
    }]);

/** Return as a key behind a word that is a suggestion, in a list or once it is made one, and the next word at once. */
for (const way of ways)
  for (const [name, before, line, command, wanted] of [
    ['a list', '<ul><li>One</li><li>Two</li></ul>', 'Two', null, 'ul:One|ul:Two more|ul:next'],
    ['a list, made after the word', '<ul><li>One</li><li>Two</li></ul>', 'Two', 'checklist', 'check:One|check:Two more|check:next'],
    ['a paragraph', '<p>One</p><p>Two</p>', 'Two', null, 'p:One|p:Two more|p:next'],
    ['a paragraph, a list after the word', '<p>One</p><p>Two</p>', 'Two', 'checklist', 'p:One|check:Two more|check:next'],
    ['a checklist', `<ul data-type="checklist">${ITEM}</ul>`, 'Track changes', null, 'check:Track changes more|check:next'],
    ['bold in a checklist', `<ul data-type="checklist">${ITEM.replace('Track changes', '<strong>Track changes</strong>')}</ul>`, 'Track changes', null, 'check:Track changes more|check:next'],
  ])
    checks.push([`Return as a key behind a new word in ${name} (${way[0]}, ${way[1] ? 'suggesting' : 'editing'}, ${way[2] ? 'composed' : 'by key'})`, async () => {
      const e = await start(way[0], before, way[1], way[2]);
      await e.cell(line, 99);
      await e.write(' more');
      await e.settled();
      if (command) await e.run(command);
      await e.key('Enter');
      await e.write('next');
      await e.settled();
      const now = await lines(e);
      const problems = now === wanted ? [] : [`has ${now}`, await e.html()];
      if (way[1]) await decided(e, way[0], before, now, problems);
      problems.push(...e.errors);
      await e.close();
      return problems;
    }]);

let failed = 0;
let ran = 0;
const lane = async () => {
  for (let next = checks.shift(); next; next = checks.shift()) {
    const [name, check] = next;
    if (only && !name.includes(only)) continue;
    ran += 1;
    const problems = await check().catch((error) => [error.message]);
    if (!problems.length) continue;
    failed += 1;
    console.log(`FAIL ${name}\n     ${problems.map((problem) => problem.slice(0, 500)).join('\n     ')}`);
  }
};
await Promise.all(Array.from({ length: 6 }, lane));
await Promise.all(Object.values(browsers).map((browser) => browser.close()));
console.log(`${ran - failed} of ${ran} ok`);
process.exit(failed ? 1 : 0);
