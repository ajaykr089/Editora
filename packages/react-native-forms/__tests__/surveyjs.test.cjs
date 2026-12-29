const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readSurvey } = require('../dist/cjs/surveyjs.js');
const { checkAnswers, createForm, findProblems } = require('../dist/cjs/engine.js');

const read = (...elements) => readSurvey({ elements });
const fieldsOf = ({ form }) => form.pages.flatMap((page) => page.fields);
const lost = ({ problems }, kind) => problems.filter((one) => one.lost === kind).map(({ at }) => at);
const basics = [{ type: 'text', inputType: 'number', name: 'n' }, { type: 'text', inputType: 'number', name: 'm' }, { type: 'boolean', name: 'yes' }, { type: 'checkbox', name: 'c', choices: ['x', 'y', 'z'] }, { type: 'dropdown', name: 'd', choices: [{ value: 1, text: 'One' }, 2] }, { type: 'text', name: 't' }, { type: 'text', inputType: 'date', name: 'day' }];
/** Whether a question with this condition is shown with these answers. */
const shows = (visibleIf, answers) => {
  const made = read(...basics, { type: 'text', name: 'it', visibleIf });
  assert.deepEqual(lost(made, 'rule'), [], visibleIf);
  return createForm(made.form, { answers }).state('it').visible;
};
const refuses = (visibleIf) => read(...basics, { type: 'text', name: 'it', visibleIf }).problems.find(({ lost }) => lost === 'rule')?.message;

test('conditions, as SurveyJS 3.5 reads them', () => {
  for (const [rule, answers, wanted] of [
    ['{n} > 5', { n: 6 }, true], ["{n} >= '6'", { n: 6 }, true], ['5 < {n}', { n: 5 }, false], ['{n} != 5', {}, true], ['{n} <= 5', {}, false],
    ['{n} = {m}', {}, true], ['{n} = {m}', { n: 1 }, false], ['{n} <= {m}', { n: 1, m: 2 }, true], ['{n} != {m}', {}, false],
    ['{yes}', { yes: true }, true], ['!{yes}', {}, true], ['{yes} = false', {}, false], ["{yes} = 'false'", { yes: false }, true],
    ["{c} contains 'X'", { c: ['x'] }, true], ["{c} contains ['x','y']", { c: ['x'] }, false], ["{c} anyof ['q','y']", { c: ['y'] }, true], ["{c} noneof ['x']", {}, true], ["{c} = ['y','x']", { c: ['x', 'y'] }, true], ["{c} = ['x']", { c: ['x', 'y'] }, false],
    ["{d} = '1'", { d: 1 }, true], ['{d} > 1', { d: 2 }, true], ['{d} = 7', { d: 1 }, false], ['{d} <> 7', { d: 1 }, true],
    ["{day} > '2026-01-31'", { day: '2026-02-01' }, true], ["{t} contains 'b'", { t: 'abc' }, true], ['{t} empty', {}, true],
    ['{n} = 1 or {m} = 1 and {yes} = true', { n: 1 }, true], ['({n} = 1 or {m} = 1) && {yes} = true', { n: 1 }, false], ['{n} notempty AND negate {yes}', { n: 0 }, true],
  ]) assert.equal(shows(rule, answers), wanted, `${rule} with ${JSON.stringify(answers)}`);
});

test('what cannot be taken over is named, and nothing is hidden or run because of it', () => {
  for (const [rule, why] of [['age({day}) > 18', /age\(\)/], ['{nope} = 1', /{nope}/], ['{n} + 1 > 3', /calculation/], ['{t} > 5', /not a number/], ['{n} = ', /too early/], ["{n} = 'a", /read at/], ['{n}', /yes or no/], ['process.exit(1)', /read/], ['('.repeat(5000), /too deeply/]]) assert.match(refuses(rule) ?? '', why, rule);
  const made = read(...basics, { type: 'text', name: 'it', isRequired: true, visibleIf: 'custom({n})' }, { type: 'ranking', name: 'r', choices: [1] }, { type: 'text', name: 'w', startWithNewLine: true, validators: [{ type: 'regex', regex: '(a+)+$' }] });
  assert.equal(createForm(made.form).state('it').visible, true);
  assert.deepEqual([lost(made, 'rule'), lost(made, 'question'), lost(made, 'detail')], [['elements[7].visibleIf', 'elements[9].validators[0]'], ['elements[8]'], ['elements[9].startWithNewLine']]);
  // A condition that asks for a question that is not there any more.
  assert.deepEqual(lost(read({ type: 'ranking', name: 'r' }, { type: 'text', name: 'a', visibleIf: '{r} notempty' }), 'rule'), ['elements[1].visibleIf']);
  // In a circle, one of them has to give in.
  const circle = read({ type: 'text', name: 'a', visibleIf: '{b} notempty' }, { type: 'text', name: 'b', visibleIf: '{a} notempty' });
  assert.deepEqual([findProblems(circle.form), lost(circle, 'rule').length], [[], 1]);
});

test('calculations', () => {
  const value = (expression, answers) => { const made = read(...basics, { type: 'paneldynamic', name: 'l', templateElements: [{ type: 'text', inputType: 'number', name: 'p' }] }, { type: 'expression', name: 'r', expression }); return lost(made, 'question').length ? 'lost' : createForm(made.form, { answers }).state('r').value; };
  for (const [sum, answers, wanted] of [
    ['{n} * {m} + 1', { n: 2, m: 3 }, 7], ['{n} + {m}', {}, 0], ['10 - {n} - 2', { n: 3 }, 5], ['20 / 2 / 5', {}, 2], ['0.1 + 0.2', {}, 0.3], ['{n} * (2 + {m})', { n: 2, m: 1 }, 6], ['{n} / {m}', { n: 1 }, undefined],
    ['sum({n}, {m}, 4)', { n: 1 }, 5], ['avg({n}, {m})', { n: 4 }, 4], ['max({n}, {m})', { n: 1, m: 2 }, 2], ['round({n}, 1)', { n: 2.25 }, 2.3], ['iif({n} > 1, 10, {m})', { n: 1, m: 3 }, 3],
    ["sumInArray({l}, 'p')", { l: [{ p: 1 }, {}, { p: 2 }] }, 3], ["avgInArray({l}, 'p')", { l: [{ p: 1 }, {}, { p: 2 }] }, 1.5], ["countInArray({l}, 'p')", { l: [{ p: 1 }, {}] }, 1], ['{n}', { n: 4 }, 4],
    ["{t} + ' ' + {t}", {}, 'lost'], ['{n} % 2', {}, 'lost'], ['today()', {}, 'lost'],
  ]) assert.equal(value(sum, answers), wanted, sum);
  // Values that are only calculated, and results that hang on each other.
  const made = readSurvey({ calculatedValues: [{ name: 'net', expression: '{n} * 2' }], elements: [basics[0], { type: 'expression', name: 'b', expression: '{a} + {net}' }, { type: 'expression', name: 'a', expression: 'nope({n})' }, { type: 'expression', name: 'c', expression: '{net} + 1' }, { type: 'text', name: 'x', visibleIf: '{c} > 4' }] });
  assert.deepEqual(lost(made, 'question'), ['elements[1]', 'elements[2]']);
  assert.equal(createForm(made.form, { answers: { n: 2 } }).state('x').visible, true);
});

test('questions become fields', () => {
  const made = read(
    { type: 'comment', name: 'a', maxLength: 9 }, { type: 'text', name: 'b', inputType: 'email', placeholder: 'x' }, { type: 'text', name: 'c', inputType: 'range', min: 5, max: 10 },
    { type: 'text', name: 'd', inputType: 'date', minValueExpression: 'today(-7)', max: '2030-01-31', defaultValueExpression: 'today()' }, { type: 'rating', name: 'e' }, { type: 'rating', name: 'f', rateMin: 0, rateMax: 100, rateStep: 10 },
    { type: 'rating', name: 'g', rateValues: [{ value: 'no', text: 'No way' }, 'ok'] }, { type: 'boolean', name: 'h', valueTrue: 'Y', valueFalse: 'N', labelTrue: 'Sure' }, { type: 'file', name: 'i', acceptedTypes: 'image/*' }, { type: 'file', name: 'j', acceptedTypes: '.pdf, .docx', maxSize: 1048576, allowMultiple: true, maxFiles: 3 },
    { type: 'signaturepad', name: 'k' }, { type: 'html', name: 'l', html: '<p>A &amp; B</p><script>bad()</script>C' }, { type: 'image', name: 'm', imageLink: 'https://x.org/a.png', imageWidth: 200, imageHeight: 100 }, { type: 'text', inputType: 'number', name: 'o', validators: [{ type: 'numeric', minValue: 1, text: 'Too few' }] },
  );
  const by = Object.fromEntries(fieldsOf(made).map((field) => [field.name, field]));
  assert.deepEqual(by.a, { name: 'a', type: 'text', maxLength: 9, long: true });
  assert.deepEqual(by.b, { name: 'b', type: 'text', format: 'email', placeholder: 'x' });
  assert.deepEqual(by.c, { name: 'c', type: 'slider', min: 5, max: 10 });
  assert.deepEqual(by.d, { name: 'd', type: 'date', min: 'today-7', max: '2030-01-31', default: 'today' });
  assert.deepEqual([by.e.type, by.e.max, by.e.look, by.f.type, by.f.step], ['rating', 5, 'numbers', 'slider', 10]);
  assert.deepEqual([by.g.type, by.g.options[0], by.h.options], ['choice', { value: 'no', label: 'No way' }, [{ value: 'Y', label: 'Sure' }, { value: 'N', label: 'No' }]]);
  assert.deepEqual([by.i, by.j], [{ name: 'i', type: 'photo', max: 1 }, { name: 'j', type: 'file', max: 3, maxSize: 1, types: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'] }]);
  assert.deepEqual([by.k.type, by.l.text, by.m.ratio, by.m.source], ['signature', 'A & B\nC', 2, 'https://x.org/a.png']);
  assert.deepEqual(checkAnswers(made.form, { o: 0 }).errors.map(({ message }) => message), ['Too few']);
});

test('panels, pages, languages and "other"', () => {
  const made = readSurvey({ locale: 'de', title: { default: 'Hallo', en: 'Hello' }, pages: [
    { name: 'p', visible: true, elements: [{ type: 'boolean', name: 'on' }, { type: 'panel', name: 'q', title: 'Part', visibleIf: '{on} = true', enableIf: '{x} empty', elements: [{ type: 'text', name: 'a', visibleIf: '{x} notempty' }, { type: 'radiogroup', name: 'x', choices: ['1'], showOtherItem: true, showNoneItem: true, otherText: 'Anders' }] }] },
    { name: 'r', visibleIf: '{on} = false', elements: [{ type: 'text', name: 'z' }] }] });
  assert.deepEqual([made.form.title, made.form.language], [{ de: 'Hallo', en: 'Hello' }, 'de']);
  const form = createForm(made.form, { language: 'en', answers: { on: true, x: 'other' } });
  assert.deepEqual([form.form.title, form.state('q_title').visible, form.state('a').visible, form.state('a').readOnly, form.pages()[1].visible], ['Hello', true, true, true, false]);
  assert.deepEqual([form.state('x').options.map(({ label }) => label), form.errors().map(({ at }) => at)], [['1', 'Anders', 'None'], ['x-Comment']]);
});

test('answers go there and back in the shape of SurveyJS', () => {
  const made = read(
    { type: 'text', name: 'first name' }, { type: 'text', name: '__proto__' }, { type: 'text', inputType: 'number', name: 'n', valueName: 'shared.count' },
    { type: 'matrix', name: 'q', columns: ['good', 'bad'], rows: ['seat', 'the door'] }, { type: 'multipletext', name: 'who', items: [{ name: 'mail', inputType: 'email' }, { name: 'age', inputType: 'number' }] },
    { type: 'matrixdropdown', name: 't', choices: ['a', 'b'], columns: [{ name: 'one' }, { name: 'two', cellType: 'text', visibleIf: "{row.one} = 'a'" }], rows: ['r1', 'r2'] },
    { type: 'matrixdynamic', name: 'rows', columns: [{ name: 'what is', cellType: 'text' }] }, { type: 'file', name: 'pic', acceptedTypes: 'image/png' },
  );
  const data = JSON.parse('{"first name":"A","__proto__":"p","shared.count":3,"q":{"seat":"good","the door":"bad"},"who":{"mail":"a@b.de","age":4},"t":{"r1":{"one":"a","two":"x"},"r2":{"one":"b"}},"rows":[{"what is":"y"}],"pic":[{"name":"p.png","type":"image/png","content":"https://x.org/p.png"}]}');
  const answers = made.fromSurvey(data);
  assert.equal(answers.pic[0].uri, 'https://x.org/p.png');
  const checked = checkAnswers(made.form, answers);
  assert.deepEqual(checked.errors, []);
  assert.equal(JSON.stringify(made.toSurvey(checked.answers)), JSON.stringify(data));
  assert.equal({}.p, undefined);
  // Not shown any more, so not sent.
  assert.equal(made.toSurvey(checkAnswers(made.form, { ...answers, t_r1_one: 'b' }).answers).t.r1.two, undefined);
  assert.deepEqual([made.fromSurvey(null), made.fromSurvey({ q: 'x', rows: 3, pic: 'y' }), made.toSurvey({})], [{}, { pic: [] }, {}]);
});

test('options from a server, with the names of our fields', () => {
  const made = read({ type: 'dropdown', name: 'the country', choices: ['de'] }, { type: 'dropdown', name: 'city', choicesByUrl: { url: 'https://x.org/{the country}', path: 'a;b', valueName: 'id' } }, { type: 'dropdown', name: 'bad', choicesByUrl: { url: 'https://{city}/x' } });
  assert.deepEqual(fieldsOf(made)[1].optionsFrom, { url: 'https://x.org/{the_country}', path: 'a.b', value: 'id', label: 'title' });
  assert.deepEqual(lost(made, 'question'), ['elements[2]']);
});

test('takes a text, and only throws for what is no form at all', () => {
  assert.equal(readSurvey('{"elements":[{"type":"text","name":"a"}]}').form.pages[0].fields[0].name, 'a');
  for (const nothing of ['{', 'null', 3, null, []]) assert.throws(() => readSurvey(nothing), { name: 'FormError' });
  assert.deepEqual(readSurvey({}).form, { pages: [{ fields: [] }] });
  assert.deepEqual(findProblems(readSurvey({ pages: [null, { elements: [null, 3, { type: 'text' }, { name: 'a' }, { name: 'a' }] }] }).form), []);
});
