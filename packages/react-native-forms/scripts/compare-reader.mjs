// Makes random forms of SurveyJS, takes them over with readSurvey, fills both in and compares what comes out.
// survey-core is not a dependency: npm install --no-save survey-core, then node scripts/compare-reader.mjs [forms] [seed]
import { createRequire } from 'node:module';
const { Model } = createRequire(process.env.SURVEY_CORE ? `${process.env.SURVEY_CORE}/` : import.meta.url)('survey-core');
const { createForm, findProblems } = createRequire(import.meta.url)('../dist/cjs/engine.js');
const { readSurvey } = createRequire(import.meta.url)('../dist/cjs/surveyjs.js');

const [forms = 200, seed = 1] = process.argv.slice(2).map(Number);
let state = seed;
const random = () => ((state = (state * 48271) % 2147483647) - 1) / 2147483646;
const below = (count) => Math.floor(random() * count);
const pick = (things) => things[below(things.length)];
const maybe = (part, thing) => (random() < part ? thing : {});
const WORDS = ['red', 'green', 'blue'], SIZES = [1, 2, 3];

function test({ name, kind }) {
  const n = () => pick([below(10), `'${below(10)}'`]);
  const word = () => pick(["'red'", "'GREEN'", "'blue'", 'red', "'none of them'"]);
  const list = () => `[${Array.from({ length: 1 + below(3) }, word).join(', ')}]`;
  const any = [`{${name}} empty`, `{${name}} notempty`];
  const own = {
    number: () => pick([`{${name}} ${pick(['>', '<', '>=', '<=', '=', '!=', '<>', 'greater', 'lessorequal'])} ${n()}`, `${n()} ${pick(['<', '>=', '='])} {${name}}`, `{${name}} anyof [1, 2, 3]`]),
    yesno: () => pick([`{${name}} = true`, `{${name}} = 'false'`, `{${name}} != true`, `{${name}}`, `!{${name}}`]),
    choice: () => pick([`{${name}} = ${word()}`, `{${name}} != ${word()}`, `{${name}} anyof ${list()}`, `{${name}} noneof ${list()}`, `{${name}} contains 'r'`]),
    size: () => `{${name}} ${pick(['>', '<=', '=', '!='])} ${n()}`,
    choices: () => pick([`{${name}} contains ${word()}`, `{${name}} notcontains ${word()}`, `{${name}} anyof ${list()}`, `{${name}} allof ${list()}`, `{${name}} noneof ${list()}`, `{${name}} = ${list()}`, `{${name}} contains ${list()}`]),
    text: () => pick([`{${name}} = 'a'`, `{${name}} <> 'b'`, `{${name}} contains 'c'`, `{${name}} anyof ['a','c']`]),
    date: () => `{${name}} ${pick(['>', '<=', '=', '!='])} '2026-0${1 + below(9)}-10'`,
  }[kind];
  return random() < 0.2 ? pick(any) : own();
}
function rule(known, deep = 0) {
  if (deep < 3 && random() < 0.35) return `${random() < 0.2 ? '!' : ''}(${rule(known, deep + 1)} ${pick(['and', 'or', '&&', '||', 'AND'])} ${rule(known, deep + 1)})`;
  if (random() < 0.1) { const numbers = known.filter(({ kind }) => kind === 'number'); if (numbers.length > 1) return `{${pick(numbers).name}} ${pick(['=', '!=', '<', '<=', '>', '>='])} {${pick(numbers).name}}`; }
  return test(pick(known)) + (deep < 3 && random() < 0.15 ? ` ${pick(['and', 'or'])} ${test(pick(known))} ${pick(['and', 'or'])} ${test(pick(known))}` : '');
}
function sum(numbers, lists, deep = 0) {
  if (deep < 3 && random() < 0.5) return `${deep ? '(' : ''}${sum(numbers, lists, deep + 1)} ${pick(['+', '-', '*'])} ${sum(numbers, lists, deep + 1)}${deep ? ')' : ''}`;
  const kind = below(8);
  if (kind === 0) return String(below(20) / 2);
  if (kind === 1) return `sum({${pick(numbers).name}}, {${pick(numbers).name}})`;
  if (kind === 2) return `avg({${pick(numbers).name}}, {${pick(numbers).name}})`;
  if (kind === 3) return `iif({${pick(numbers).name}} > ${below(9)}, ${1 + below(9)}, ${below(9)})`;
  if (kind === 4 && lists.length) return `${pick(['sumInArray', 'avgInArray'])}({${pick(lists).name}}, 'count')`;
  if (kind === 5 && lists.length) return `countInArray({${pick(lists).name}}, 'count')`;
  return `{${pick(numbers).name}}`;
}
/** Also names we have to change. */
const nameOf = (index) => pick([`q${index}`, `q${index}`, `question ${index}`, `${index}. Frage`]);

function makeSurvey() {
  const known = [], elements = [], lists = [];
  const count = 6 + below(20);
  let into = elements;
  for (let index = 0; index < count; index++) {
    if (random() < 0.12) { const panel = { type: 'panel', name: `panel${index}`, elements: [], ...maybe(0.6, known.length ? { visibleIf: rule(known) } : {}) }; elements.push(panel); into = panel.elements; } else if (random() < 0.2) into = elements;
    const name = nameOf(index);
    const numbers = known.filter(({ kind }) => kind === 'number');
    const kind = pick(['number', 'number', 'yesno', 'choice', 'choices', 'text', 'date', 'size', ...(numbers.length ? ['result', 'result', 'list', 'matrix', 'parts'] : [])]);
    const base = { name, ...maybe(0.3, { isRequired: true }), ...maybe(known.length ? 0.45 : 0, known.length ? { visibleIf: rule(known) } : {}) };
    if (known.length && random() < 0.15) { delete base.isRequired; base.requiredIf = rule(known); }
    if (kind === 'result') { into.push({ name, type: 'expression', expression: sum(numbers, lists), visibleIf: base.visibleIf }); continue; }
    if (kind === 'list') {
      const item = { name, type: 'paneldynamic', ...maybe(0.5, { minPanelCount: 1 }), templateElements: [{ type: 'text', inputType: 'number', name: 'count', isRequired: random() < 0.3 }, { type: 'dropdown', name: 'colour', choices: WORDS, visibleIf: `{panel.count} > ${below(6)}` }, { type: 'expression', name: 'twice', expression: '{panel.count} * 2' }, { type: 'text', name: 'why', visibleIf: `{panel.colour} = 'red' or {${pick(numbers).name}} > 4`, isRequired: true }] };
      into.push(item); lists.push({ name, kind, item }); continue;
    }
    if (kind === 'matrix') { into.push({ name, type: 'matrix', isAllRowRequired: base.isRequired, visibleIf: base.visibleIf, columns: WORDS, rows: ['one', { value: 'row two', text: 'Two' }] }); known.push({ name: `${name}.one`, kind: 'choice', parent: name, sub: 'one' }, { name: `${name}.row two`, kind: 'choice', parent: name, sub: 'row two' }); continue; }
    if (kind === 'parts') { into.push({ name, type: 'multipletext', visibleIf: base.visibleIf, items: [{ name: 'a', inputType: 'number', isRequired: base.isRequired }, { name: 'b b' }] }); known.push({ name: `${name}.a`, kind: 'number', parent: name, sub: 'a' }); continue; }
    into.push({ ...base, ...{
      number: { type: 'text', inputType: 'number', ...maybe(0.4, { validators: [{ type: 'numeric', minValue: 2, maxValue: 9 }] }), ...maybe(0.2, { min: 1, max: 8 }) },
      yesno: { type: 'boolean' }, text: { type: 'text', ...maybe(0.3, { validators: [{ type: 'text', minLength: 2 }] }) }, date: { type: 'text', inputType: 'date' },
      choice: { type: pick(['radiogroup', 'dropdown']), choices: WORDS, ...maybe(0.3, { showOtherItem: true }), ...maybe(0.2, { showNoneItem: true }) },
      size: { type: pick(['radiogroup', 'dropdown', 'rating']), choices: SIZES, rateMax: 3 },
      choices: { type: pick(['checkbox', 'tagbox']), choices: WORDS.map((value) => ({ value, text: value.toUpperCase() })), ...maybe(0.3, { validators: [{ type: 'answercount', minCount: 2 }] }), ...maybe(0.2, { maxSelectedChoices: 2 }) },
    }[kind] });
    const made = into[into.length - 1];
    if (made.type === 'rating') delete made.choices; else delete made.rateMax;
    known.push({ name, kind });
  }
  return { elements, known, lists };
}

/** Theirs say that a question is visible, also when its panel is not. */
const isShown = (question) => question.isVisible && question.isParentVisible;

const valueOf = (kind) => ({ number: () => below(12), yesno: () => random() < 0.5, choice: () => pick(WORDS), size: () => pick(SIZES), choices: () => pick([['red'], ['green', 'blue'], ['red', 'blue']]), text: () => pick(['a', 'b', 'abc']), date: () => `2026-0${1 + below(9)}-10` })[kind]();

let same = 0, fields = 0, shown = 0, errors = 0, results = 0, unlike = {};
for (let count = 0; count < forms; count++) {
  const { elements, known, lists } = makeSurvey();
  const json = { elements };
  const { form, problems, toSurvey, fromSurvey } = readSurvey(json);
  const differences = findProblems(form).map(({ at, message }) => `${at} ${message}`);
  // Everything in these forms has to be taken over.
  for (const { at, lost, message } of problems) if (lost !== 'detail' && !message.startsWith('"None"')) differences.push(`${at}: ${message}`);
  const data = {};
  for (const { name, kind, parent, sub } of known) {
    if (random() < 0.3) continue;
    if (!parent) data[name] = valueOf(kind); else (data[parent] ??= {})[sub] = valueOf(kind);
  }
  for (const { name } of lists) if (random() < 0.7) data[name] = Array.from({ length: 1 + below(3) }, () => ({ ...maybe(0.8, { count: below(9) }), ...maybe(0.7, { colour: pick(WORDS) }), ...maybe(0.5, { why: 'b' }) }));
  // Theirs keep hidden answers in conditions, ours do not. So hidden ones are taken out, the first one in the form first.
  let yours;
  for (;;) {
    yours = new Model(json);
    yours.data = structuredClone(data);
    const first = yours.getAllQuestions().find((question) => !isShown(question) && question.name in data);
    if (!first) break;
    delete data[first.name];
  }
  const answers = fromSurvey(data);
  const mine = createForm(form, { answers });
  yours.validate(true);
  const got = toSurvey(mine.answers());
  const wrong = new Set(mine.errors().map(({ at }) => at));
  const nested = (question, before, id) => {
    const name = before + id;
    fields++;
    const type = question.getType();
    const visible = mine.state(name).visible;
    if (visible) shown++;
    if (visible !== isShown(question)) return differences.push(`${name} shown ${visible}, theirs ${isShown(question)}: ${question.visibleIf}`);
    if (!visible) return;
    if (type === 'expression') { results++; if (Math.abs((mine.state(name).value ?? 0) - (question.value ?? 0)) > 1e-6) differences.push(`${name} is ${mine.state(name).value}, theirs ${question.value}: ${question.expression}`); return; }
    const bad = wrong.has(name);
    if (bad) errors++;
    if (bad !== question.errors.length > 0) differences.push(`${name} error ${bad}, theirs ${question.errors.map((error) => error.text)}: ${JSON.stringify(question.value)}`);
  };
  const oursOf = new Map(); // their name -> ours
  for (const page of form.pages) for (const field of page.fields) { const probe = toSurvey({ [field.name]: field.type === 'list' ? [] : 'x' }); const [theirs] = Object.keys(probe); if (theirs && typeof probe[theirs] !== 'object' || field.type === 'list') oursOf.set(theirs, field.name); }
  for (const question of yours.getAllQuestions()) {
    const type = question.getType();
    if (type === 'matrix' || type === 'multipletext') continue; // compared by what comes out
    if (type === 'paneldynamic') { const name = oursOf.get(question.name); if (mine.state(name).visible !== isShown(question)) differences.push(`${name} shown, theirs not`); continue; }
    if (!oursOf.has(question.name)) { differences.push(`${question.name} is missing`); continue; }
    nested(question, '', oursOf.get(question.name));
  }
  // What is sent. Theirs: after completing, without the hidden ones, as it is their usual way.
  yours.clearIncorrectValues();
  // A result of 0 and an empty row say nothing.
  const tidy = (value) => {
    if (Array.isArray(value)) { const list = value.map(tidy); return list.some((one) => one !== undefined) ? list : undefined; }
    if (typeof value === 'number') return value ? Number(value.toPrecision(9)) : undefined;
    if (!value || typeof value !== 'object') return value;
    const parts = Object.entries(value).map(([name, one]) => [name, tidy(one)]).filter(([, one]) => one !== undefined);
    return parts.length ? Object.fromEntries(parts.sort(([a], [b]) => (a < b ? -1 : 1))) : undefined;
  };
  yours.clearInvisibleValues = 'onHiddenContainer';
  yours.doComplete?.(true);
  const [a, b] = [tidy(got), tidy(yours.data)].map((one) => JSON.stringify(one));
  if (a !== b && !differences.length) differences.push(`sends ${a}, theirs ${b}`);
  if (process.env.SHOW === String(count)) console.log(JSON.stringify({ json, data, form, answers }));
  if (!differences.length) same++;
  else { unlike[count] = differences; if (Object.keys(unlike).length <= 6) console.log(`form ${count}:`, differences.slice(0, 3).join('\n   ')); }
}
console.log(`${same} of ${forms} forms the same (${fields} fields, ${shown} shown, ${results} results, ${errors} with an error)`);
process.exitCode = same === forms ? 0 : 1;
