/**
 * Builds the spell-check plugin's English word list from a Hunspell dictionary.
 *
 *   npm pack dictionary-en@4.0.0 && tar xzf dictionary-en-4.0.0.tgz
 *   node scripts/build-spell-dictionary.mjs package
 *
 * The affix rules are applied here, once, so that the browser needs neither the rules nor a Hunspell engine. Three
 * lists of our own are added: words the dictionary (2020, American, no compounds of the last decade) does not have,
 * the British spellings of its words, and a mark on the commonest words, which rank first among suggestions.
 *
 * The words are sorted and front-coded: each entry starts with one character for how many letters it shares with the
 * word before it ("0" to "?", 0 to 15), then the rest of the word, then "*" for a common word or "!" for one that is
 * accepted but never suggested.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = process.argv[2];
if (!source) {
  console.error('Usage: node scripts/build-spell-dictionary.mjs <folder with index.dic, index.aff and license>');
  process.exit(1);
}
const pluginDir = join(dirname(fileURLToPath(import.meta.url)), '../packages/plugins/spell-check');

// ---- Affix rules
const rules = new Map();
let noSuggestFlag = '';
for (const line of readFileSync(join(source, 'index.aff'), 'utf8').split('\n')) {
  const [kind, flag, strip, add, condition] = line.trim().split(/\s+/);
  if (kind === 'NOSUGGEST') noSuggestFlag = flag;
  if (kind !== 'PFX' && kind !== 'SFX') continue;
  if (condition === undefined) {
    rules.set(flag, { prefix: kind === 'PFX', cross: strip === 'Y', entries: [] });
    continue;
  }
  const pattern = kind === 'PFX' ? `^${condition}` : `${condition}$`;
  rules.get(flag).entries.push({ strip: strip === '0' ? '' : strip, add, test: new RegExp(pattern) });
}

const applySuffix = (word, { strip, add, test }) => (test.test(word) ? word.slice(0, word.length - strip.length) + add : null);

const words = new Map();
const WORD = /^[A-Za-z]+(?:'[A-Za-z]+)*$/;
const add = (word, noSuggest) => {
  // "dog's" is checked as "dog".
  if (WORD.test(word) && !/'s$/.test(word)) words.set(word, Boolean(noSuggest) || Boolean(words.get(word)));
};

for (const line of readFileSync(join(source, 'index.dic'), 'utf8').split('\n').slice(1)) {
  const [word, flags = ''] = line.trim().split('/');
  if (!word) continue;
  const noSuggest = noSuggestFlag && flags.includes(noSuggestFlag);
  add(word, noSuggest);
  const own = [...flags].map((flag) => rules.get(flag)).filter(Boolean);
  const prefixes = own.filter((rule) => rule.prefix).flatMap((rule) => rule.entries.map((entry) => entry.add));
  for (const prefix of prefixes) add(prefix + word, noSuggest);
  for (const rule of own) {
    if (rule.prefix) continue;
    for (const entry of rule.entries) {
      const form = applySuffix(word, entry);
      if (!form) continue;
      add(form, noSuggest);
      if (rule.cross) for (const prefix of prefixes) add(prefix + form, noSuggest);
    }
  }
}
const fromDictionary = words.size;

// ---- British spellings of the words that are there
const OUR = 'ardor armor behavior candor clamor clangor color demeanor dishonor enamor endeavor favor fervor flavor harbor honor humor labor misdemeanor neighbor odor parlor rancor rigor rumor savior savor splendor succor tumor valor vapor vigor watercolor'.split(' ');
const ourPattern = new RegExp(`^(.*?)(${OUR.map((word) => word.slice(0, -2)).join('|')})or(.*)$`, 'i');
/** Only these endings: "humorous", "honorary", "collaborate" and "deodorant" keep "-or-" in British English too. */
const TAKES_OUR =
  /^(?:s|ed|ing|ings|er|ers|ful|fully|fulness|less|lessly|lessness|able|ably|ableness|y|ies|ier|iest|iness|ite|ites|itism|al|ally|ism|hood|hoods|ly|liness|some|fast|fastness|blind|blindness|master|masters|monger|mongers|way|ways|saving|ware)?$/;
const DOUBLE = /^((?:.*)(?:abel|ancel|annel|avel|arshal|edal|entrall?|etal|evel|ibel|ignal|ival|odel|otal|ounsel|quarrel|rowel|unnel|uel|arvel|ravel|rial|encil|ounsell?))(ed|ing|er|ers|ings|or|ors)$/;
const PAIRS = {
  center: 'centre', centers: 'centres', centered: 'centred', centering: 'centring', theater: 'theatre', theaters: 'theatres',
  meter: 'metre', meters: 'metres', kilometer: 'kilometre', kilometers: 'kilometres', centimeter: 'centimetre', centimeters: 'centimetres',
  millimeter: 'millimetre', millimeters: 'millimetres', liter: 'litre', liters: 'litres', fiber: 'fibre', fibers: 'fibres', caliber: 'calibre',
  luster: 'lustre', somber: 'sombre', specter: 'spectre', meager: 'meagre', maneuver: 'manoeuvre', maneuvers: 'manoeuvres', maneuvered: 'manoeuvred',
  defense: 'defence', defenses: 'defences', offense: 'offence', offenses: 'offences', license: 'licence', licenses: 'licences', pretense: 'pretence',
  gray: 'grey', grays: 'greys', grayer: 'greyer', grayish: 'greyish', program: 'programme', programs: 'programmes', check: 'cheque', checks: 'cheques',
  tire: 'tyre', tires: 'tyres', curb: 'kerb', curbs: 'kerbs', pajamas: 'pyjamas', plow: 'plough', plows: 'ploughs', plowed: 'ploughed', plowing: 'ploughing',
  skeptic: 'sceptic', skeptics: 'sceptics', skeptical: 'sceptical', skeptically: 'sceptically', skepticism: 'scepticism', mustache: 'moustache', mustaches: 'moustaches',
  aluminum: 'aluminium', airplane: 'aeroplane', airplanes: 'aeroplanes', catalog: 'catalogue', catalogs: 'catalogues', cataloged: 'catalogued',
  dialog: 'dialogue', dialogs: 'dialogues', analog: 'analogue', analogs: 'analogues', jewelry: 'jewellery', artifact: 'artefact', artifacts: 'artefacts',
  cozy: 'cosy', mom: 'mum', moms: 'mums', practice: 'practise', practices: 'practises', practiced: 'practised', practicing: 'practising', story: 'storey', stories: 'storeys',
  enroll: 'enrol', enrolls: 'enrols', enrollment: 'enrolment', enrollments: 'enrolments', fulfill: 'fulfil', fulfills: 'fulfils', fulfillment: 'fulfilment',
  installment: 'instalment', installments: 'instalments', skillful: 'skilful', skillfully: 'skilfully', willful: 'wilful', instill: 'instil', distill: 'distil',
  judgment: 'judgement', judgments: 'judgements', aging: 'ageing', acknowledgment: 'acknowledgement', acknowledgments: 'acknowledgements',
  learned: 'learnt', spelled: 'spelt', burned: 'burnt', dreamed: 'dreamt', toward: 'towards', forward: 'forwards', afterward: 'afterwards',
  pediatric: 'paediatric', pediatrician: 'paediatrician', pediatricians: 'paediatricians', orthopedic: 'orthopaedic', anesthetic: 'anaesthetic', anesthesia: 'anaesthesia',
  anesthetist: 'anaesthetist', encyclopedia: 'encyclopaedia', diarrhea: 'diarrhoea', estrogen: 'oestrogen', fetus: 'foetus', hemoglobin: 'haemoglobin', leukemia: 'leukaemia',
  anemia: 'anaemia', anemic: 'anaemic', hemorrhage: 'haemorrhage', gynecologist: 'gynaecologist', gynecology: 'gynaecology', archeology: 'archaeology', archeologist: 'archaeologist',
  woolen: 'woollen', marvelous: 'marvellous', marvelously: 'marvellously', traveler: 'traveller', travelers: 'travellers', jeweler: 'jeweller', jewelers: 'jewellers',
  counselor: 'counsellor', counselors: 'counsellors', disk: 'disc', disks: 'discs', omelet: 'omelette', omelets: 'omelettes', draft: 'draught', drafts: 'draughts',
  routing: 'routeing', specialty: 'speciality', specialties: 'specialities', ax: 'axe', gage: 'gauge', mold: 'mould', molds: 'moulds', moldy: 'mouldy', smolder: 'smoulder', smoldering: 'smouldering',
};
/** "size" and its compounds are never "-ise". */
const ONLY_IZE = /^(?:cap|down|out|over|re|right|super|up)?siz/;
for (const [word, noSuggest] of [...words]) {
  const lower = word.toLowerCase();
  if (word !== lower) continue;
  const our = ourPattern.exec(word);
  if (our && TAKES_OUR.test(our[3])) add(`${our[1]}${our[2]}our${our[3]}`, noSuggest);
  const ize = /^(.{3,})iz(e|es|ed|ing|er|ers|able|ation|ations|ational)$/.exec(word);
  if (ize && !ONLY_IZE.test(word)) add(`${ize[1]}is${ize[2]}`, noSuggest);
  const yze = /^(.{2,}al|.*paral)yz(e|es|ed|ing|er|ers)$/.exec(word);
  if (yze) add(`${yze[1]}ys${yze[2]}`, noSuggest);
  const double = DOUBLE.exec(word);
  if (double && !/ll$|^starvel/.test(double[1])) add(`${double[1]}l${double[2]}`, noSuggest);
  if (PAIRS[word]) add(PAIRS[word], noSuggest);
}
const british = words.size - fromDictionary;
if (process.argv.includes('--british')) console.log([...words.keys()].slice(fromDictionary).join(' '));

// Real but rare words that are nearly always a missing apostrophe.
['cant', 'cants', 'wont'].forEach((word) => words.delete(word));

// ---- Words of our own
const extra = readFileSync(join(pluginDir, 'dictionary/extra-words.txt'), 'utf8').split('\n').map((line) => line.replace(/#.*/, '').trim()).filter(Boolean).flatMap((line) => line.split(/\s+/));
const already = extra.filter((word) => words.has(word));
if (already.length) console.log('Not needed in extra-words.txt:', already.join(' '));
extra.forEach((word) => add(word, false));

const common = new Set(readFileSync(join(pluginDir, 'dictionary/common-words.txt'), 'utf8').split(/\s+/).filter(Boolean));

// ---- Front coding
let previous = '';
let coded = '';
const sorted = [...words].sort(([a], [b]) => (a < b ? -1 : 1));
for (const [word, noSuggest] of sorted) {
  let shared = 0;
  while (shared < 15 && shared < word.length && word[shared] === previous[shared]) shared++;
  coded += String.fromCharCode(48 + shared) + word.slice(shared) + (noSuggest ? '!' : common.has(word) ? '*' : '');
  previous = word;
}

writeFileSync(
  join(pluginDir, 'src/dictionary.en.ts'),
  `/*! Generated by scripts/build-spell-dictionary.mjs: do not edit. ${words.size} words.
 * Derived from the en_US Hunspell dictionary (SCOWL), Copyright 2000-2018 by Kevin Atkinson, with changes.
 * The full notices, which have to stay with copies, are in DICTIONARY-LICENSE. */
export const ENGLISH_WORDS =
  ${JSON.stringify(coded)};
`,
);
const notice = `The English word list of the spell checker in this package (dictionary.en) is a modified version of the
en_US Hunspell dictionary, as published in the npm package dictionary-en 4.0.0. Its affix rules have been applied, and
British spellings and newer words have been added. The notices of the original follow.

--------------------------------------------------------------------------------

${readFileSync(join(source, 'license'), 'utf8')}`;
// The notices have to go with every package that carries the words.
for (const folder of [pluginDir, join(pluginDir, '..'), join(pluginDir, '../../core')]) writeFileSync(join(folder, 'DICTIONARY-LICENSE'), notice);
console.log({ words: words.size, fromDictionary, british, extra: extra.length, kilobytes: Math.round(coded.length / 1024) });
if (process.argv.includes('--missing')) console.log([...common].filter((word) => !words.has(word) && !words.has(word[0].toUpperCase() + word.slice(1)) && !words.has(word.toUpperCase())).join(' '));
