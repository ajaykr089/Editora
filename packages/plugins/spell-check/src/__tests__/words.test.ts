import { beforeAll, describe, expect, it } from 'vitest';
import { loadEnglish, toDictionary, type SpellCheckDictionary } from '../dictionary';
import { editDistance } from '../suggestions';
import { findWords, isMisspelled, suggestFor } from '../words';

let english: SpellCheckDictionary;
beforeAll(async () => {
  english = await loadEnglish();
});

const wrong = (text: string, dictionary = english) =>
  findWords(text)
    .filter((found) => isMisspelled(found, dictionary, (word, best) => editDistance(word.toLowerCase(), best.toLowerCase(), 1) <= 1))
    .map((found) => found.word);

describe('ordinary prose', () => {
  it.each([
    'The onboarding workflow now covers microservices, webhooks and Kubernetes clusters.',
    "We shouldn't've waited; the team's roadmap, the stakeholders' notes and Priya's draft weren't ready.",
    'The café’s résumé was naïve, and it’s fine.',
    'Colour, behaviour, organise, analysing, centre, travelled, grey, favourite, licence, programme.',
    'Color, behavior, organize, analyzing, center, traveled, gray, favorite, license, program.',
    'A well-known co-founder re-entered the pre-release, non-technical, up-to-date meeting about add-ons.',
    'NASA and the WHO met at 4pm on the 21st in room B2 for a Q3 review.',
    'Write to jane.doe@exmple.co or see https://exmple.com/teh/pge, www.exmpl.org, exmple.com and reprot.docx.',
    'Hello {{ frst_name }}, ask @jsmth about #lanch in /usr/lcal/bin and set max_wdth or innerHTML.',
    'Ravindranath met Oyelaran in Thiruvananthapuram on Monday.',
    'co\u00adop\u00ader\u00ada\u00adtion', // soft hyphens
  ])('finds nothing wrong in: %s', (text) => {
    expect(wrong(text)).toEqual([]);
  });

  it('finds the mistakes', () => {
    expect(wrong('I recieved teh reprot untill tommorow, definately.')).toEqual(['recieved', 'teh', 'reprot', 'untill', 'tommorow', 'definately']);
    expect(wrong('They dont know, we cant and it wont.')).toEqual(['dont', 'cant', 'wont']);
    expect(wrong('on monday in paris')).toEqual(['monday', 'paris']);
    expect(wrong('a well-knwon thing')).toEqual(['knwon']);
  });

  it('catches a mistake in the first word of a sentence, but leaves names there alone', () => {
    expect(wrong('Ths report is late. Thier reply is not.')).toEqual(['Ths', 'Thier']);
    expect(wrong('Kowalczyk replied. Etelligens did too.')).toEqual([]);
  });

  it('knows the place of each word in the text', () => {
    const text = 'Dear {{name}}, the “teh” is wrong';
    const found = findWords(text).find((item) => item.word === 'teh')!;
    expect(text.slice(found.start, found.end)).toBe('teh');
  });
});

describe('suggestions', () => {
  it.each([
    ['dont', "don't"],
    ['cant', "can't"],
    ['monday', 'Monday'],
    ['Thier', 'Their'],
    ['sentense', 'sentence'],
    ['speling', 'spelling'],
    ['goverment', 'government'],
    ['accomodate', 'accommodate'],
  ])('offers "%s" -> "%s" first', (word, right) => {
    expect(suggestFor(word, english)[0]).toBe(right);
  });

  it('accepts strong language but never suggests it', () => {
    expect(english.has('fuck')).toBe(true);
    for (const typo of ['fuk', 'fukc', 'shti', 'cnut']) {
      expect(suggestFor(typo, english).filter((word) => /fuck|shit|cunt/i.test(word))).toEqual([]);
    }
  });
});

describe('other dictionaries', () => {
  it('takes a list of words, the commonest first', () => {
    const german = toDictionary(['der', 'Hund', 'Katze', 'läuft']);
    expect(wrong('der Hund läuft schnel', german)).toEqual(['schnel']);
    expect(suggestFor('leuft', german)).toEqual(['läuft']);
  });

  it('takes an object of its own', () => {
    const own = { has: (word: string) => word !== 'nope', suggest: () => ['yes'] };
    expect(toDictionary(own)).toBe(own);
    expect(wrong('this is nope', own)).toEqual(['nope']);
  });

  it('takes a Set, which has a has() of its own', () => {
    expect(toDictionary(new Set(['one', 'two'])).suggest?.('onee')).toEqual(['one']);
  });
});
