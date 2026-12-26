const assert = require('node:assert/strict');
const { test } = require('node:test');
const { typed, queryAt, format, replace, trimmed, writeMentions, isRtl } = require('../dist/cjs/text.js');

const ana = { id: '1', label: 'Ana', trigger: '@', start: 3, end: 7 };
const hi = { text: 'Hi @Ana ok', mentions: [ana] };
const at = (start, end = start) => ({ start, end });
const named = ({ text, mentions }) => mentions.map((mention) => text.slice(mention.start, mention.end));

test('mentions move with the text around them, and end when they are cut into', () => {
  assert.deepEqual(named(typed(hi, 'Oh Hi @Ana ok', at(0)).content), ['@Ana']);
  assert.deepEqual(named(typed(hi, 'Hi @Ana okay', at(10)).content), ['@Ana']);
  assert.deepEqual(typed(hi, 'Hi @An ok', at(7)).content, { text: 'Hi @An ok', mentions: [] });
  assert.deepEqual(typed(hi, 'Hi @Axna ok', at(5)).content.mentions, []);
  assert.deepEqual(typed(hi, '', at(0, 10)).content, { text: '', mentions: [] });
});

test('with equal characters side by side, the caret tells what was typed', () => {
  // A second @ before the mention, not in it.
  const before = typed({ text: '@Ana', mentions: [{ ...ana, start: 0, end: 4 }] }, '@@Ana', at(0));
  assert.deepEqual([named(before.content), before.caret], [['@Ana'], 1]);
  // An a after it, although it could also be one in the middle of "Anaa".
  const after = typed({ text: '@Ana', mentions: [{ ...ana, start: 0, end: 4 }] }, '@Anaa', at(4));
  assert.deepEqual([named(after.content), after.caret], [['@Ana'], 5]);
  // Backspace on one of two spaces behind it.
  const back = typed({ text: '@Ana  x', mentions: [{ ...ana, start: 0, end: 4 }] }, '@Ana x', at(6));
  assert.deepEqual([named(back.content), back.caret], [['@Ana'], 5]);
});

test('any edit gives the text the phone has, with mentions that are whole', () => {
  let seed = 7;
  const random = (below) => (seed = (seed * 16807) % 2147483647) % below;
  for (let round = 0; round < 3000; round += 1) {
    const content = { text: 'aa @aa a @aa aa', mentions: [{ id: '1', label: 'aa', trigger: '@', start: 3, end: 6 }, { id: '2', label: 'aa', trigger: '@', start: 9, end: 12 }] };
    const start = random(16);
    const end = Math.min(15, start + random(5));
    const by = ['', 'a', ' ', '@', 'aa ', '@aa'][random(6)];
    const text = content.text.slice(0, start) + by + content.text.slice(end);
    const next = typed(content, text, at(start, end));
    assert.equal(next.content.text, text);
    for (const name of named(next.content)) assert.equal(name, '@aa');
    // Those not touched stay.
    for (const mention of content.mentions) if (text !== content.text && (mention.end <= start || mention.start >= end)) assert.ok(next.content.mentions.some(({ id }) => id === mention.id), JSON.stringify([start, end, by]));
  }
});

test('a trigger is looked for at the caret', () => {
  const triggers = [{ trigger: '@' }, { trigger: '/', onlyAtStart: true }];
  const look = (text, caret = text.length, mentions = []) => queryAt({ text, mentions }, at(caret), triggers);
  assert.deepEqual(look('Hi @an'), { trigger: '@', text: 'an', start: 3, end: 6 });
  assert.deepEqual(look('Hi @an there', 5), { trigger: '@', text: 'a', start: 3, end: 5 });
  assert.equal(look('(@b').text, 'b');
  assert.equal(look('@'.concat('Ünal')).text, 'Ünal');
  for (const text of ['me@a.co', 'Hi @an ', 'and/or', 'see /help', '']) assert.equal(look(text), undefined, text);
  assert.equal(look('/he').trigger, '/');
  assert.equal(look('Hi @Ana', 7, [ana]), undefined);
  assert.equal(queryAt({ text: '@an', mentions: [] }, at(0, 3), triggers), undefined);
});

test('buttons write Markdown and take it away again', () => {
  const plain = (text) => ({ text, mentions: [] });
  const bold = format(plain('a word b'), at(2, 6), 'bold');
  assert.deepEqual([bold.content.text, bold.selection], ['a **word** b', at(4, 8)]);
  assert.deepEqual(format(bold.content, bold.selection, 'bold'), { content: plain('a word b'), selection: at(2, 6) });
  assert.equal(format(plain('a word b'), at(1, 7), 'code').content.text, 'a `word` b');
  assert.deepEqual(format(plain(''), at(0), 'italic'), { content: plain('__'), selection: at(1) });
  const listed = format(plain('one\ntwo\nthree'), at(1, 6), 'list');
  assert.equal(listed.content.text, '- one\n- two\nthree');
  assert.equal(format(listed.content, listed.selection, 'list').content.text, 'one\ntwo\nthree');
  assert.deepEqual(format(plain('one'), at(3), 'list'), { content: plain('- one'), selection: at(5) });
  assert.deepEqual(format(plain('- one'), at(0), 'list'), { content: plain('one'), selection: at(0) });
  assert.deepEqual(named(format(hi, at(0, 2), 'bold').content), ['@Ana']);
});

test('a message is sent without the space around it, and mentions can be written your way', () => {
  const content = trimmed({ text: '\n Hi @Ana ok ', mentions: [{ ...ana, start: 5, end: 9 }] });
  assert.deepEqual([content.text, named(content)], ['Hi @Ana ok', ['@Ana']]);
  assert.equal(writeMentions(content, ({ id }) => `<@${id}>`), 'Hi <@1> ok');
  assert.equal(replace(hi, 0, 2, '').text, ' @Ana ok');
  assert.deepEqual([isRtl('1. مرحبا'), isRtl('Hi مرحبا'), isRtl('12 :)'), isRtl('שלום')], [true, false, undefined, true]);
});
