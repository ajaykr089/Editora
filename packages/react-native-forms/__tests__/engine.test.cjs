const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createForm, checkAnswers, findProblems, readForm, FormError } = require('../dist/cjs/engine.js');

const one = (...fields) => ({ pages: [{ fields }] });
const text = (name, more) => ({ name, type: 'text', ...more });
const number = (name, more) => ({ name, type: 'number', ...more });
const yesno = (name, more) => ({ name, type: 'yesno', ...more });
const order = one(
  text('plate', { required: true }),
  yesno('damaged'),
  text('what', { showIf: { damaged: true }, required: true }),
  { name: 'parts', type: 'list', fields: [number('count'), number('price'), { name: 'sum', type: 'result', value: { multiply: ['count', 'price'] } }] },
  { name: 'total', type: 'result', value: { sum: 'parts', of: 'sum' } },
);

test('a field appears with its condition and leaves the answers with it', () => {
  const form = createForm(order);
  assert.equal(form.state('what').visible, false);
  form.set('damaged', true);
  form.set('what', 'Dent');
  assert.deepEqual(form.answers(), { damaged: true, what: 'Dent' });
  form.set('damaged', false);
  assert.deepEqual(form.answers(), { damaged: false });
  form.set('damaged', true);
  assert.equal(form.state('what').value, 'Dent');
});

test('rows, their results and the total over them', () => {
  const form = createForm(order);
  const [a, b] = [form.addRow('parts'), form.addRow('parts')];
  form.set(`parts/${a}/count`, 3);
  form.set(`parts/${a}/price`, 0.1);
  form.set(`parts/${b}/count`, 2);
  assert.equal(form.state('total').value, 0.3);
  form.set(`parts/${b}/price`, 5);
  assert.equal(form.state('total').value, 10.3);
  form.removeRow('parts', a);
  assert.deepEqual(form.answers(), { parts: [{ count: 2, price: 5, sum: 10 }], total: 10 });
  assert.throws(() => form.state(`parts/${a}/count`));
});

test('only what depends on a change hears of it', () => {
  const form = createForm(order);
  const heard = [];
  for (const id of ['plate', 'damaged', 'what', 'parts', 'total']) form.watch(id, () => heard.push(id));
  form.set('plate', 'AB 12');
  assert.deepEqual(heard.splice(0), ['plate']);
  form.set('damaged', false);
  assert.deepEqual(heard.splice(0), ['damaged']);
  form.set('damaged', true);
  assert.deepEqual(heard.splice(0).sort(), ['damaged', 'what']);
  const row = form.addRow('parts');
  assert.deepEqual(heard.splice(0), ['parts']);
  form.set(`parts/${row}/count`, 2);
  assert.deepEqual(heard, []);
  form.set(`parts/${row}/price`, 2);
  assert.deepEqual(heard, ['total']);
});

test('several changes at once are heard once, after all of them', () => {
  const form = createForm(one(number('a'), number('b'), { name: 'c', type: 'result', value: { add: ['a', 'b'] } }));
  const seen = [];
  form.watch('c', () => seen.push(form.state('c').value));
  form.batch(() => { form.set('a', 1); form.set('b', 2); });
  assert.deepEqual(seen, [3]);
});

test('a listener that is taken away hears nothing', () => {
  const form = createForm(order);
  let heard = 0;
  const stop = form.watch('plate', () => heard++);
  form.set('plate', 'A');
  stop();
  form.set('plate', 'B');
  assert.equal(heard, 1);
});

test('errors are shown after leaving a field, or when the form is checked', () => {
  const form = createForm(order);
  assert.equal(form.state('plate').error, null);
  form.leave('plate');
  assert.equal(form.state('plate').error, 'Please fill this in.');
  form.set('plate', '   ');
  assert.equal(form.state('plate').error, 'Please fill this in.');
  form.set('plate', 'AB');
  assert.equal(form.state('plate').error, null);
  form.set('damaged', true);
  assert.equal(form.state('what').error, null);
  assert.deepEqual(form.check().map(({ at }) => at), ['what']);
  assert.equal(form.state('what').error, 'Please fill this in.');
});

test('a field that appears after a check is not wrong yet', () => {
  const form = createForm(order);
  assert.deepEqual(form.check().map(({ at }) => at), ['plate']);
  form.set('damaged', true);
  assert.equal(form.state('what').error, null);
  assert.deepEqual(form.check().map(({ at }) => at), ['plate', 'what']);
});

test('every check of text, number, choice and list', () => {
  const cases = [
    [text('a', { minLength: 3 }), 'ab', 'abc'], [text('a', { maxLength: 2 }), 'abc', 'ab'],
    [text('a', { format: 'email' }), 'me@home', 'me@home.org'], [text('a', { format: 'url' }), 'home.org', 'https://home.org'],
    [text('a', { format: 'phone' }), 'call me', '+49 (30) 12-34'], [number('a', { min: 2 }), 1, 2], [number('a', { max: 2 }), 3, 2],
    [number('a', { decimals: 0 }), 1.5, 2], [number('a', { decimals: 2 }), 1.005, 1.01], [number('a'), '5', 5],
    [{ name: 'a', type: 'choice', options: ['x', { value: 2, label: 'Two' }] }, '2', 2], [yesno('a'), 'yes', false],
    [{ name: 'a', type: 'list', minRows: 2, fields: [text('b')] }, [{ b: 'x' }], [{ b: 'x' }, { b: 'y' }]],
    [{ name: 'a', type: 'list', maxRows: 1, fields: [text('b')] }, [{ b: 'x' }, { b: 'y' }], [{ b: 'x' }]],
    [{ name: 'a', type: 'list', fields: [text('b')] }, 'x', [{ b: 'x' }]], [{ name: 'a', type: 'list', fields: [text('b')] }, [3], []],
  ];
  for (const [field, bad, good] of cases) {
    assert.equal(checkAnswers(one(field), { a: bad }).errors.length, 1, JSON.stringify([field, bad]));
    assert.deepEqual(checkAnswers(one(field), { a: good }).errors, [], JSON.stringify([field, good]));
  }
});

test('checks of the form itself, also between two fields', () => {
  const form = one(text('start'), text('end', { checks: [{ if: { end: { under: { field: 'start' } } }, say: 'Ends before it starts.' }] }));
  assert.deepEqual(checkAnswers(form, { start: '2026-02-01', end: '2026-01-01' }).errors, [{ at: 'end', id: 'end', message: 'Ends before it starts.' }]);
  assert.deepEqual(checkAnswers(form, { start: '2026-02-01', end: '2026-03-01' }).errors, []);
});

test('a server does not believe results, hidden answers or unknown names', () => {
  const { answers, errors } = checkAnswers(order, { plate: 'A', damaged: false, what: 'x', total: 1, extra: 1, parts: [{ count: 2, price: 3, sum: 99, more: 1 }] });
  assert.deepEqual(answers, { plate: 'A', damaged: false, parts: [{ count: 2, price: 3, sum: 6 }], total: 6 });
  assert.deepEqual(errors, []);
  assert.deepEqual(checkAnswers(order, { parts: [{ count: 'x' }], plate: 'A' }).errors.map(({ at }) => at), ['parts[0].count']);
  assert.equal(checkAnswers(order, null).errors.length, 1);
  assert.equal(checkAnswers(order, { plate: 'A', parts: Array(5000).fill({}) }).errors.length, 1);
  assert.deepEqual(checkAnswers(order, JSON.parse('{"__proto__":{"plate":"x"}}')).errors.map(({ at }) => at), ['plate']);
});

test('errors from a server find their field and go when it changes', () => {
  const form = createForm(order);
  const row = form.addRow('parts');
  assert.deepEqual(form.tell({ plate: 'Unknown plate', 'parts[0].count': 'Not in stock', nope: '?' }), ['nope']);
  assert.equal(form.state('plate').error, 'Unknown plate');
  assert.equal(form.state(`parts/${row}/count`).error, 'Not in stock');
  form.set('plate', 'B');
  assert.equal(form.state('plate').error, null);
});

test('what cannot be read is an error, and not an answer', () => {
  const form = createForm(one(number('a')));
  form.set('a', undefined, 'Please enter a number.');
  assert.deepEqual(form.answers(), {});
  assert.equal(form.check().length, 1);
  form.set('a', 4);
  assert.deepEqual([form.answers(), form.errors()], [{ a: 4 }, []]);
});

test('answers from before are taken over without the defaults of a new form', () => {
  const form = one(text('a', { default: 'x' }), { name: 'l', type: 'list', minRows: 2, fields: [number('n', { default: 7 })] });
  assert.deepEqual(createForm(form).answers(), { a: 'x', l: [{ n: 7 }, { n: 7 }] });
  assert.deepEqual(createForm(form, { answers: { l: [{ n: 1 }] } }).answers(), { l: [{ n: 1 }] });
});

test('conditions', () => {
  const scoped = (showIf, answers) => 'z' in checkAnswers(one(text('a'), number('n'), yesno('y'), text('z', { showIf })), { z: 'z', ...answers }).answers;
  const cases = [
    [{ a: 'x' }, { a: 'x' }, { a: 'y' }], [{ n: { over: 2 } }, { n: 3 }, { n: 2 }], [{ n: { under: 2 } }, { n: 1 }, {}], [{ n: { atLeast: 2, atMost: 3 } }, { n: 3 }, { n: 4 }],
    [{ a: { not: 'x' } }, {}, { a: 'x' }], [{ a: { oneOf: ['x', 'y'] } }, { a: 'y' }, { a: 'z' }], [{ a: { includes: 'b' } }, { a: 'abc' }, { a: 'xyz' }],
    [{ a: { answered: false } }, { a: ' ' }, { a: 'x' }], [{ any: [{ a: 'x' }, { y: true }] }, { y: true }, { y: false }], [{ all: [{ a: 'x' }, { y: true }] }, { a: 'x', y: true }, { a: 'x' }],
    [{ not: { y: true } }, {}, { y: true }], [{ a: 'x', y: true }, { a: 'x', y: true }, { y: true }], [{ y: false }, { y: false }, {}],
  ];
  for (const [condition, yes, no] of cases) {
    assert.equal(scoped(condition, yes), true, JSON.stringify([condition, yes]));
    assert.equal(scoped(condition, no), false, JSON.stringify([condition, no]));
  }
});

test('calculations', () => {
  const of = (value, answers) => checkAnswers(one(number('a'), number('b'), { name: 'l', type: 'list', fields: [number('n'), yesno('y')] }, { name: 'r', type: 'result', value }), answers).answers.r;
  const l = [{ n: 1, y: true }, { n: 4 }, {}];
  for (const [value, answers, wanted] of [
    [{ add: ['a', 'b'] }, { a: 1 }, 1], [{ add: ['a', 'b'] }, {}, undefined], [{ subtract: ['a', 'b'] }, { a: 1 }, undefined], [{ multiply: ['a', 'b', 2] }, { a: 3, b: 4 }, 24],
    [{ divide: ['a', 'b'] }, { a: 1, b: 0 }, undefined], [{ round: { divide: ['a', 3] }, to: 2 }, { a: 2 }, 0.67], [{ round: 'a', to: 2 }, { a: 1.005 }, 1.01], [{ round: 'a' }, { a: -2.5 }, -3],
    [{ least: ['a', 'b'] }, { a: 3, b: 2 }, 2], [{ most: ['a', 'b'] }, { a: 3 }, 3], [{ count: 'l' }, { l }, 3], [{ count: 'l', where: { y: true } }, { l }, 1], [{ sum: 'l', of: 'n' }, { l }, 5],
    [{ sum: 'l', of: { multiply: ['n', 'a'] } }, { l, a: 2 }, 10], [{ average: 'l', of: 'n' }, { l }, 2.5], [{ when: { a: { over: 1 } }, then: 'b', else: 0 }, { a: 2, b: 9 }, 9],
  ]) assert.equal(of(value, answers), wanted, JSON.stringify([value, answers]));
});

test('all problems of a form, each with its place', () => {
  const problems = findProblems({ pages: [{ showIf: { gone: 1 }, fields: [
    text('a'), text('a'), text('__proto__'), { type: 'text' }, { name: 'b', type: 'map' }, text('c', { showIf: { a: { bigger: 1 } } }), { name: 'd', type: 'choice', options: [] },
    { name: 'e', type: 'result', value: { sum: 'a', of: 'x' } }, { name: 'f', type: 'result', value: 'eval(1)' }, number('g', { default: 'x' }), text('h', { checks: [{}] }),
  ] }] });
  assert.deepEqual(problems.map(({ at }) => at.replace('pages[0].', '')), ['fields[1].name', 'fields[2].name', 'fields[3].name', 'fields[4].type', 'showIf.gone', 'fields[5].showIf.a.bigger', 'fields[6].options', 'fields[7].value.sum', 'fields[8].value', 'fields[9].default', 'fields[10].checks[0]']);
  assert.throws(() => readForm('{'), FormError);
  assert.throws(() => readForm('null'), FormError);
  assert.throws(() => createForm(one(text('a', { showIf: { b: 'x' } }))), /there is no field "b" here/);
  assert.deepEqual(readForm(JSON.stringify(order)), order);
});

test('circles are refused, also through lists and pages', () => {
  const circle = (form) => assert.match(findProblems(form)[0]?.message ?? '', /depends on itself/);
  circle(one(text('a', { showIf: { b: 'x' } }), text('b', { showIf: { a: 'x' } })));
  circle(one({ name: 'l', type: 'list', fields: [{ name: 's', type: 'result', value: { sum: 'l', of: 's' } }] }));
  circle({ pages: [{ showIf: { a: 'x' }, fields: [text('a')] }] });
  assert.deepEqual(findProblems(one(text('a', { required: { b: 'x' } }), text('b', { required: { a: 'x' } }))), []);
});

test('a field of a row sees its neighbours first, then the form', () => {
  const form = one(number('n'), { name: 'l', type: 'list', fields: [number('n'), text('t', { showIf: { n: 1 } })] }, { name: 'm', type: 'list', fields: [text('t', { showIf: { n: 1 } })] });
  assert.deepEqual(checkAnswers(form, { n: 1, l: [{ n: 2, t: 'x' }], m: [{ t: 'x' }] }).answers, { n: 1, l: [{ n: 2 }], m: [{ t: 'x' }] });
});

test('a chain of 490 conditions, read from its end, and one that is too long', () => {
  const chain = (length) => one(...Array.from({ length }, (_, index) => text(`q${index}`, index ? { showIf: { [`q${index - 1}`]: { answered: true } } } : {})));
  const form = createForm(chain(490));
  form.watch('q489', () => {});
  for (let index = 489; index >= 0; index--) form.set(`q${index}`, 'x');
  assert.equal(Object.keys(form.answers()).length, 490);
  form.set('q0', undefined);
  assert.deepEqual(form.answers(), {});
  assert.match(findProblems(chain(600))[0].message, /chain of more than 500/);
});

test('days, times, ratings, sliders and several choices are checked', () => {
  const now = { today: '2024-02-29' };
  const wrong = (field, value) => checkAnswers(one({ name: 'x', ...field }), { x: value }, now).errors[0]?.message ?? null;
  for (const [field, value, message] of [
    [{ type: 'date' }, '2027-02-29', 'This answer does not fit.'],
    [{ type: 'date' }, '2027-2-9', 'This answer does not fit.'],
    [{ type: 'date', max: 'today-18y' }, '2006-02-28', null],
    [{ type: 'date', max: 'today-18y' }, '2006-03-01', 'Please choose 2006-02-28 or earlier.'],
    [{ type: 'date', min: 'today+1d' }, '2024-02-29', 'Please choose 2024-03-01 or later.'],
    [{ type: 'date', min: 'today-1m', max: 'today' }, '2024-01-29', null],
    [{ type: 'time', min: '08:00', max: '17:00' }, '17:01', 'Please choose 17:00 or earlier.'],
    [{ type: 'time' }, '24:00', 'This answer does not fit.'],
    [{ type: 'time' }, '08:00:30', 'This answer does not fit.'],
    [{ type: 'rating' }, 6, 'Please enter 5 or less.'],
    [{ type: 'rating' }, 0, 'Please enter 1 or more.'],
    [{ type: 'rating' }, 2.5, 'Please enter a whole number.'],
    [{ type: 'rating', min: 0, max: 10 }, 0, null],
    [{ type: 'slider', min: 0, max: 1, step: 0.1 }, 0.3, null],
    [{ type: 'slider', min: 0, max: 1, step: 0.1 }, 0.35, 'This answer does not fit.'],
    [{ type: 'slider', min: 0, max: 10, step: 3 }, 10, null],
    [{ type: 'slider', min: 0, max: 10 }, '5', 'This answer does not fit.'],
    [{ type: 'choices', options: ['a', 'b', 'c'] }, ['a', 'z'], 'Please choose one of the options.'],
    [{ type: 'choices', options: ['a', 'b', 'c'] }, ['a', 'a'], 'This answer does not fit.'],
    [{ type: 'choices', options: ['a', 'b', 'c'] }, 'a', 'This answer does not fit.'],
    [{ type: 'choices', options: ['a', 'b', 'c'], minChoices: 2 }, ['a'], 'Please choose at least 2.'],
    [{ type: 'choices', options: ['a', 'b', 'c'], maxChoices: 1 }, ['a', 'b'], 'Please choose at most 1.'],
    [{ type: 'choices', options: ['a', 'b', 'c'], required: true }, [], 'Please fill this in.'],
  ]) assert.equal(wrong(field, value), message, `${JSON.stringify(field)} ${JSON.stringify(value)}`);
});

test('conditions see several choices, and days in their order', () => {
  const form = createForm(one(
    { name: 'c', type: 'choices', options: ['a', 'b'] }, { name: 'from', type: 'date' }, { name: 'to', type: 'date', checks: [{ if: { to: { under: { field: 'from' } } }, say: 'Before the start.' }] },
    text('x', { showIf: { c: { includes: 'b' } } }),
  ));
  form.set('c', ['a']);
  assert.equal(form.state('x').visible, false);
  form.set('c', ['a', 'b']);
  assert.equal(form.state('x').visible, true);
  form.batch(() => { form.set('from', '2027-10-01'); form.set('to', '2027-09-30'); });
  assert.deepEqual(form.errors().map(({ message }) => message), ['Before the start.']);
});

test('pages are checked one by one', () => {
  const form = createForm({ pages: [{ fields: [text('a', { required: true })] }, { fields: [{ name: 'l', type: 'list', minRows: 1, fields: [text('b', { required: true })] }] }] });
  assert.deepEqual(form.check(0).map(({ at }) => at), ['a']);
  const [, inner] = form.errors();
  assert.equal(inner.at, 'l[0].b');
  assert.equal(form.pageOf(inner.id), 1);
  assert.equal(form.state(inner.id).error, null);
});

test('a draft keeps hidden answers, and goes on in a new form', () => {
  const form = one({ name: 'd', type: 'yesno' }, text('w', { showIf: { d: true } }), { name: 'day', type: 'date', default: 'today' }, { name: 'l', type: 'list', minRows: 1, fields: [text('b')] });
  const first = createForm(form, { today: '2027-01-02' });
  first.set('d', true); first.set('w', 'dent'); first.set('d', false);
  assert.deepEqual(first.answers(), { d: false, day: '2027-01-02', l: [{}] });
  const kept = JSON.parse(JSON.stringify(first.draft()));
  const next = createForm(form, { answers: kept, tolerant: true });
  next.set('d', true);
  assert.deepEqual(next.answers(), { d: true, w: 'dent', day: '2027-01-02', l: [{}] });
  // A list that came later begins with the rows it needs.
  assert.equal(createForm(form, { answers: {}, tolerant: true }).state('l').rows.length, 1);
  assert.equal(createForm(form, { answers: {} }).state('l').rows.length, 0);
});

test('problems of the new fields are named', () => {
  const says = (field) => findProblems(one({ name: 'x', ...field })).map(({ at, message }) => `${at.replace('pages[0].fields[0]', 'x')} ${message}`);
  for (const [field, wanted] of [
    [{ type: 'date', min: 'yesterday' }, /^x\.min needs a day/], [{ type: 'date', default: 'soon' }, /^x\.default/], [{ type: 'time', max: '25:00' }, /^x\.max needs a time/],
    [{ type: 'time', step: 0 }, /^x\.step needs minutes/], [{ type: 'rating', max: 20 }, /at most 10/], [{ type: 'slider', min: 5, max: 5 }, /higher "max"/], [{ type: 'slider', min: 0, max: 5, step: -1 }, /over 0/],
    [{ type: 'choices', options: [] }, /^x\.options/], [{ type: 'picture', source: 'javascript:alert(1)', description: '' }, /^x\.source/], [{ type: 'picture', source: 'https://a.b/c.png' }, /^x\.description/],
  ]) assert.match(says(field).join(), wanted, JSON.stringify(field));
  assert.match(findProblems(one({ name: 'n', type: 'note' }, text('x', { showIf: { n: { answered: true } } })))[0].message, /has no answer/);
});

test('photos, files, signatures and locations from outside are checked, and cleaned of what does not belong', () => {
  const engine = require('../dist/cjs/engine.js');
  const form = { pages: [{ fields: [
    { name: 'photos', type: 'photo', min: 2, max: 3 }, { name: 'papers', type: 'file', types: ['application/pdf', 'text/*'], maxSize: 1 },
    { name: 'sign', type: 'signature', typing: false }, { name: 'where', type: 'location' }, { name: 'more', type: 'text', showIf: { photos: { answered: true } } },
  ] }] };
  assert.deepEqual(engine.findProblems(form), []);
  const wrong = (answers) => Object.fromEntries(engine.checkAnswers(form, answers).errors.map(({ at, message }) => [at, message]));
  const file = (more) => ({ uri: 'https://example.com/a', name: 'a', ...more });
  const points = [1, 2, 3, 0];
  assert.deepEqual(wrong({ photos: [file()] }), { photos: 'Please add at least 2.' });
  assert.deepEqual(wrong({ photos: [file(), file(), file(), file()] }), { photos: 'At most 3.' });
  assert.deepEqual(wrong({ photos: [file(), file({ type: 'video/mp4' })] }), { photos: 'This kind of file cannot be used here.' });
  assert.deepEqual(wrong({ papers: [file({ type: 'TEXT/plain' }), file({ type: 'application/pdf', size: 2 * 1024 * 1024 })] }), { papers: 'At most 1 MB for each file.' });
  for (const bad of ['x', [], [1], [{ name: 'a' }], [{ uri: '' }], [file({ uri: 'x'.repeat(9000) })], Array(101).fill(file()), { uri: 'a' }]) if (bad.length !== 0) assert.deepEqual(wrong({ papers: bad }), { papers: 'This answer does not fit.' }, JSON.stringify(bad).slice(0, 50));
  for (const bad of ['x', {}, { width: 1, height: 1, strokes: [] }, { width: 1, height: 1, strokes: [{ points: [1, 2, 3] }] }, { width: 1, height: 1, strokes: [{ points: [1, 2, 3, null] }] }, { width: 1, height: 1, strokes: [], typed: { text: 'Ada' } }]) assert.deepEqual(wrong({ sign: bad }), { sign: 'This answer does not fit.' });
  for (const bad of ['x', { latitude: 91, longitude: 0 }, { latitude: '1', longitude: 0 }, { latitude: 0, longitude: NaN }]) assert.deepEqual(wrong({ where: bad }), { where: 'This answer does not fit.' });
  const { answers, errors } = engine.checkAnswers(form, {
    photos: [file({ evil: 1, size: -1, width: 5 }), file({ name: 7 })], sign: { width: 1, height: 1, evil: 1, strokes: [{ points, evil: 1, color: '#fff' }] }, where: { latitude: 1, longitude: 2, evil: 1, at: 'never' }, more: 'x',
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(answers, { photos: [file({ width: 5 }), file({ name: 'file' })], sign: { width: 1, height: 1, strokes: [{ points, color: '#fff' }] }, where: { latitude: 1, longitude: 2 }, more: 'x' });
  const draft = engine.createForm(form, { tolerant: true, answers: { photos: [file(), 5], sign: 'x', where: { latitude: 1, longitude: 2 } } });
  assert.deepEqual(draft.answers(), { photos: [file()], where: { latitude: 1, longitude: 2 } });
});

test('wrong settings of photos and files are found', () => {
  const engine = require('../dist/cjs/engine.js');
  const find = (field) => engine.findProblems({ pages: [{ fields: [{ name: 'a', ...field }] }] }).map(({ at }) => at.split('.').pop());
  assert.deepEqual(find({ type: 'photo', max: 101, min: 1.5, from: 'disk' }), ['min', 'max', 'from']);
  assert.deepEqual(find({ type: 'file', types: 'pdf', maxSize: 0 }), ['types', 'maxSize']);
  assert.deepEqual(find({ type: 'text', scan: [] }), ['scan']);
  for (const type of ['photo', 'file', 'signature', 'location']) assert.deepEqual(find({ type, default: [] }), ['default']);
});

test('places of photos, also in rows', () => {
  const engine = require('../dist/cjs/engine.js');
  const form = { pages: [{ fields: [{ name: 'photos', type: 'photo' }, { name: 'parts', type: 'list', fields: [{ name: 'photos', type: 'photo' }] }] }] };
  const file = (uri) => ({ uri, name: uri });
  const answers = { parts: [{}, { photos: [file('b'), file('c')] }], photos: [file('a')] };
  assert.deepEqual(engine.filesIn(form, answers).map(({ at, file }) => `${at} ${file.uri}`), ['photos[0] a', 'parts[1].photos[0] b', 'parts[1].photos[1] c']);
  assert.equal(engine.mapFiles(form, answers, (one) => ({ ...one, uri: `${one.uri}!` })).parts[1].photos[1].uri, 'c!');
  assert.equal(answers.parts[1].photos[1].uri, 'c');
  const made = engine.createForm(form, { answers });
  const id = made.idAt('parts[1].photos');
  assert.equal(made.placeOf(id), 'parts[1].photos');
  assert.equal(made.has(id), true);
  assert.equal(made.idAt('parts[7].photos'), undefined);
});

const { checkAnswersWithOptions, inLanguage } = require('../dist/cjs/engine.js');
const many = { language: 'en', title: { en: 'Order', de: 'Auftrag' }, pages: [{ title: { en: 'First', 'pt-BR': 'Primeira' }, fields: [
  { name: 'kind', type: 'choice', label: { en: 'Kind', de: 'Art' }, options: [{ value: 'a', label: { en: 'Big', de: 'Groß' } }, 'b'], checks: [{ if: { kind: 'b' }, say: { en: 'Not now', de: 'Nicht jetzt' } }] },
  { name: 'rows', type: 'list', fields: [{ name: 'what', type: 'text', hint: { fr: 'Quoi' }, placeholder: 'x' }] },
] }] };

test('texts in several languages', () => {
  const de = createForm(many, { language: 'de-CH', answers: { kind: 'b', rows: [{}] } });
  assert.equal(de.form.title, 'Auftrag');
  assert.equal(de.state('kind').field.label, 'Art');
  assert.deepEqual(de.state('kind').options, [{ value: 'a', label: 'Groß' }, { value: 'b', label: 'b' }]);
  assert.deepEqual(de.errors().map(({ message }) => message), ['Nicht jetzt']);
  // Missing there: the language of the form, else what there is.
  assert.equal(de.pages()[0].title, 'First');
  assert.equal(de.state(de.fieldsOf('rows', de.state('rows').rows[0])[0]).field.hint, 'Quoi');
  assert.equal(inLanguage(many, 'pt').pages[0].title, 'Primeira');
  assert.equal(inLanguage(many).title, 'Order');
  assert.equal(inLanguage(order, 'de'), order);
  assert.equal(checkAnswers(many, { kind: 'b' }, { language: 'de' }).errors[0].message, 'Nicht jetzt');
  assert.equal(many.title.de, 'Auftrag');
  const wrong = (label) => findProblems(one({ name: 'a', type: 'text', label })).length;
  assert.deepEqual([wrong({}), wrong({ en: 1 }), wrong(3), wrong({ en: '' })], [1, 1, 1, 0]);
});

const cities = one(
  { name: 'country', type: 'choice', label: 'Country', options: ['de', 'fr'] },
  { name: 'city', type: 'choice', optionsFrom: { url: 'https://x.org/cities?c={country}', path: 'data.list', value: 'id', label: 'name' } },
  { name: 'street', type: 'choices', optionsFrom: { url: 'https://x.org/streets/{city}' } },
);
const list = (...names) => ({ data: { list: names.map((name) => ({ id: name.toLowerCase(), name })) } });

test('options from a server', () => {
  const form = createForm(cities, { tolerant: true });
  assert.deepEqual([form.state('city').optionsState, form.state('city').optionsNeed], ['waiting', 'Country']);
  assert.deepEqual(form.missingOptions(), []);
  form.set('country', 'de');
  assert.equal(form.state('city').optionsState, 'loading');
  const [{ url, ...rest }] = form.missingOptions();
  assert.equal(url, 'https://x.org/cities?c=de');
  assert.deepEqual(rest, { id: 'city', at: 'city', name: 'city' });
  form.setOptions('city', url, 'failed');
  assert.equal(form.state('city').optionsState, 'failed');
  assert.deepEqual(form.missingOptions(), []);
  form.setOptions('city', url, null);
  assert.equal(form.missingOptions().length, 1);
  // Too late: another country was chosen meanwhile.
  form.set('country', 'fr');
  form.setOptions('city', url, list('Berlin'));
  assert.equal(form.state('city').options, undefined);
  form.set('country', 'de');
  form.setOptions('city', url, list('Berlin', 'Hamburg', 'Berlin'));
  assert.deepEqual(form.state('city').options, [{ value: 'berlin', label: 'Berlin' }, { value: 'hamburg', label: 'Hamburg' }]);
  form.set('city', 'berlin');
  form.setOptions('street', 'https://x.org/streets/berlin', ['A', 'B', 3, null, {}]);
  form.set('street', ['A', 3]);
  assert.deepEqual(form.answers(), { country: 'de', city: 'berlin', street: ['A', 3] });
  // What hangs on it goes with it, down to the last.
  let told = 0;
  form.watchAnswers(() => told++);
  form.set('country', 'fr');
  assert.deepEqual(form.answers(), { country: 'fr' });
  assert.equal(told, 1);
  assert.throws(() => form.setOptions('city', form.optionsUrl('city'), { data: 1 }), /no list/);
});

test('a draft waits for its options, and loses those that are gone', () => {
  const form = createForm(cities, { tolerant: true, answers: { country: 'de', city: 'bonn', street: ['A', 'B'] } });
  assert.deepEqual(form.answers(), { country: 'de', city: 'bonn', street: ['A', 'B'] });
  form.setOptions('street', form.optionsUrl('street'), ['B']);
  assert.deepEqual(form.answers().street, ['B']);
  form.setOptions('city', form.optionsUrl('city'), list('Berlin'));
  assert.deepEqual(form.answers(), { country: 'de' });
});

test('an answer never decides which server is asked', () => {
  const wrong = (url) => findProblems(one(text('a'), { name: 'c', type: 'choice', optionsFrom: { url } })).length > 0;
  for (const url of ['https://{a}/x', 'https://x.{a}', 'https://x.org:{a}/', '//evil.org/x', '\\\\evil', 'javascript:1', 'file:///etc', '{a}/x', '', 3, undefined, 'https://x.org/{b}']) assert.ok(wrong(url), String(url));
  for (const url of ['https://x.org/{a}', 'http://10.0.2.2:4000/x?y={a}', 'https://x.org?{a}', 'cities?c={a}', '/cities/{a}']) assert.ok(!wrong(url), url);
  const form = createForm(one(text('a'), { name: 'c', type: 'choice', optionsFrom: { url: 'https://x.org/{a}/list' } }));
  const urlFor = (value) => { form.set('a', value); return form.optionsUrl('c'); };
  assert.equal(urlFor('b/../c?d#ü'), 'https://x.org/b%2F..%2Fc%3Fd%23%C3%BC/list');
  assert.equal(urlFor('..'), undefined);
  assert.equal(urlFor(' . '), undefined);
  assert.equal(urlFor('\ud800'), undefined);
  assert.ok(findProblems(one({ name: 'c', type: 'choice', options: ['a'], optionsFrom: { url: 'https://x.org' } })).length);
  assert.match(findProblems(one({ name: 'a', type: 'choice', optionsFrom: { url: '/{b}' } }, { name: 'b', type: 'choice', optionsFrom: { url: '/{a}' } }))[0].message, /depends on itself/);
});

test('a server compares with the options too, or says that it could not', async () => {
  const answers = { country: 'de', city: 'paris' };
  assert.deepEqual(checkAnswers(cities, answers), { answers, errors: [], unchecked: ['city'] });
  const asked = [];
  const loadOptions = async ({ url }) => { asked.push(url); return url.includes('cities') ? list('Berlin') : []; };
  const checked = await checkAnswersWithOptions(cities, answers, { loadOptions });
  assert.deepEqual([checked.errors.map(({ at }) => at), checked.unchecked, asked], [['city'], [], ['https://x.org/cities?c=de']]);
  assert.deepEqual((await checkAnswersWithOptions(cities, { country: 'de', city: 'berlin' }, { loadOptions })).errors, []);
  // Nobody can have chosen a city without a country.
  assert.deepEqual(checkAnswers(cities, { city: 'berlin' }).errors.map(({ at }) => at), ['city']);
  await assert.rejects(checkAnswersWithOptions(cities, answers, { loadOptions: async () => { throw new Error('down'); } }), /down/);
  await assert.rejects(checkAnswersWithOptions(cities, answers, { loadOptions: async () => null }), /no list/);
  // Made-up answers do not make a server ask another one endlessly.
  const rows = { pages: [{ fields: [{ name: 'rows', type: 'list', fields: [text('a'), { name: 'c', type: 'choice', optionsFrom: { url: 'https://x.org/{a}' } }] }] }] };
  let count = 0;
  const flood = await checkAnswersWithOptions(rows, { rows: Array.from({ length: 200 }, (_, index) => ({ a: `n${index}`, c: 'x' })) }, { loadOptions: async () => { count++; return ['x']; } });
  assert.deepEqual([count, flood.unchecked.length, flood.unchecked[0]], [50, 150, 'rows[50].c']);
});
