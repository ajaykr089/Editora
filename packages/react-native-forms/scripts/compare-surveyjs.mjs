// Fills made-up forms at random in this engine and in SurveyJS's (MIT), and compares what comes out.
// survey-core is not a dependency: npm install --no-save survey-core, then node scripts/compare-surveyjs.mjs [forms] [seed]
import { createRequire } from 'node:module';
const { Model } = createRequire(process.env.SURVEY_CORE ? `${process.env.SURVEY_CORE}/` : import.meta.url)('survey-core');
const { createForm } = createRequire(import.meta.url)('../dist/cjs/engine.js');

const [forms = 200, seed = 1] = process.argv.slice(2).map(Number);
let state = seed;
const random = () => ((state = (state * 48271) % 2147483647) - 1) / 2147483646;
const below = (count) => Math.floor(random() * count);
const pick = (things) => things[below(things.length)];
const OPTIONS = ['red', 'green', 'blue'];
const shows = { over: '>', under: '<', atLeast: '>=', atMost: '<=' };

/** One condition for both. Only fields that come before are named, so there are no circles. */
function condition(before, deep = 0) {
  if (deep < 2 && random() < 0.3) {
    const [a, b] = [condition(before, deep + 1), condition(before, deep + 1)];
    const both = random() < 0.5;
    return { ours: { [both ? 'all' : 'any']: [a.ours, b.ours] }, theirs: `(${a.theirs} ${both ? 'and' : 'or'} ${b.theirs})` };
  }
  const { name, type } = pick(before);
  if (random() < 0.2) { const yes = random() < 0.5; return { ours: { [name]: { answered: yes } }, theirs: `({${name}} ${yes ? 'notempty' : 'empty'})` }; }
  if (type === 'number') { const test = pick(Object.keys(shows)); const by = below(10) + 1; return { ours: { [name]: { [test]: by, answered: true } }, theirs: `({${name}} notempty and {${name}} ${shows[test]} ${by})` }; }
  if (type === 'yesno') { const yes = random() < 0.5; return { ours: { [name]: yes }, theirs: `({${name}} = ${yes})` }; }
  if (type === 'choices') { const value = pick(OPTIONS); return { ours: { [name]: { includes: value } }, theirs: `({${name}} contains '${value}')` }; }
  const value = type === 'choice' ? pick(OPTIONS) : pick(['a', 'b']);
  return { ours: { [name]: value }, theirs: `({${name}} = '${value}')` };
}

function makeForm() {
  const ours = [], theirs = [], known = [];
  const count = 5 + below(20);
  for (let index = 0; index < count; index++) {
    const name = `q${index}`;
    const type = pick(['text', 'number', 'yesno', 'choice', 'choices', ...(index > 2 ? ['list'] : [])]);
    const mine = { name, type }, yours = { name, isRequired: random() < 0.4 };
    if (yours.isRequired) mine.required = true;
    if (known.length && random() < 0.6) { const when = condition(known); mine.showIf = when.ours; yours.visibleIf = when.theirs; }
    if (type === 'text') Object.assign(yours, { type: 'text' });
    if (type === 'yesno') Object.assign(yours, { type: 'boolean' });
    if (type === 'choice') { mine.options = OPTIONS; Object.assign(yours, { type: 'radiogroup', choices: OPTIONS }); }
    if (type === 'choices') { Object.assign(mine, { options: OPTIONS, minChoices: 1 + below(2), maxChoices: 2 }); Object.assign(yours, { type: 'checkbox', choices: OPTIONS, validators: [{ type: 'answercount', minCount: mine.minChoices, maxCount: 2 }] }); }
    if (type === 'number') { Object.assign(mine, { min: 2, max: 9 }); Object.assign(yours, { type: 'text', inputType: 'number', validators: [{ type: 'numeric', minValue: 2, maxValue: 9 }] }); }
    if (type === 'list') {
      mine.fields = [{ name: 'count', type: 'number' }, { name: 'price', type: 'number' }, { name: 'sum', type: 'result', value: { multiply: ['count', 'price'] } }];
      Object.assign(yours, { type: 'paneldynamic', panelCount: 0, templateElements: [{ type: 'text', name: 'count', inputType: 'number' }, { type: 'text', name: 'price', inputType: 'number' }, { type: 'expression', name: 'sum', expression: '{panel.count} * {panel.price}' }] });
      ours.push(mine, { name: `${name}t`, type: 'result', value: { sum: name, of: 'sum' } });
      theirs.push(yours, { type: 'expression', name: `${name}t`, expression: `sumInArray({${name}}, 'sum')` });
      continue;
    }
    ours.push(mine);
    theirs.push(yours);
    known.push(mine);
  }
  return { ours: { pages: [{ fields: ours }] }, theirs: { clearInvisibleValues: 'none', elements: theirs } };
}

const valueOf = ({ type }) => type === 'text' ? pick(['a', 'b', 'c']) : type === 'number' ? below(12) : type === 'yesno' ? random() < 0.5 : type === 'choice' ? pick(OPTIONS) : type === 'choices' ? OPTIONS.slice(below(3)) : Array.from({ length: 1 + below(3) }, () => ({ count: 1 + below(5), price: 1 + below(50) / 10 }));

let same = 0, fields = 0, shown = 0, errors = 0;
for (let form = 0; form < forms; form++) {
  const { ours, theirs } = makeForm();
  const all = ours.pages[0].fields.filter(({ type }) => type !== 'result');
  const answers = {};
  for (let turn = 0; turn < all.length * 2; turn++) { const field = pick(all); if (random() < 0.2) delete answers[field.name]; else answers[field.name] = valueOf(field); }
  // Ours: one change after the other, as a person makes them.
  const mine = createForm(ours);
  for (const field of all) {
    const value = answers[field.name];
    if (value === undefined) continue;
    if (field.type !== 'list') mine.set(field.name, value);
    else for (const row of value) { const key = mine.addRow(field.name); for (const [name, one] of Object.entries(row)) mine.set(`${field.name}/${key}/${name}`, one); }
  }
  // Theirs keep hidden answers in conditions, ours do not. So hidden ones are taken out until nothing changes any more.
  let data = structuredClone(answers), yours;
  for (;;) {
    yours = new Model(theirs);
    yours.data = structuredClone(data);
    const hidden = Object.keys(data).filter((name) => !yours.getQuestionByName(name).isVisible);
    if (!hidden.length) break;
    // The first one in the form decides over those after it.
    delete data[all.map(({ name }) => name).find((name) => hidden.includes(name))];
  }
  const differences = [];
  yours.validate(true);
  const got = mine.answers();
  const wrong = new Set(mine.errors().map(({ at }) => at));
  for (const field of ours.pages[0].fields) {
    const question = yours.getQuestionByName(field.name);
    fields++;
    const visible = mine.state(field.name).visible;
    if (visible) shown++;
    if (visible !== question.isVisible) differences.push(`${field.name} shown ${visible}, theirs ${question.isVisible}`);
    if (!visible) continue;
    if (field.type === 'result') {
      // An empty sum is 0 for them, and no answer for us.
      if (Math.abs((got[field.name] ?? 0) - (question.value ?? 0)) > 1e-9) differences.push(`${field.name} is ${got[field.name]}, theirs ${question.value}`);
      continue;
    }
    if (wrong.has(field.name)) errors++;
    if (wrong.has(field.name) !== question.errors.length > 0) differences.push(`${field.name} error ${wrong.has(field.name)}, theirs ${question.errors.map((error) => error.text)} for ${JSON.stringify(answers[field.name])}`);
    if (field.type !== 'list' && JSON.stringify(got[field.name]) !== JSON.stringify(question.isEmpty() ? undefined : question.value)) differences.push(`${field.name} is ${got[field.name]}, theirs ${question.value}`);
  }
  if (!differences.length) same++;
  else console.log(`form ${form}:`, differences.slice(0, 3).join('; '));
}
console.log(`${same} of ${forms} forms the same (${fields} fields, ${shown} shown, ${errors} with an error)`);
process.exitCode = same === forms ? 0 : 1;
