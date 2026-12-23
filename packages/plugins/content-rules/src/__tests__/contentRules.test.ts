import { afterEach, describe, expect, it, vi } from 'vitest';
import { testEditor } from '../../../shared/__tests__/testEditor';
import { ContentRulesPlugin, type ContentRulesPluginOptions } from '../ContentRulesPlugin.native';
import { findPhrase, readingEase, splitSentences } from '../prose';

const audit = async (html: string, options: ContentRulesPluginOptions = {}) => {
  const made = testEditor(html, [ContentRulesPlugin({ minReadabilityScore: 0, ...options })]);
  await made.run('runContentRulesAudit');
  let issues: any[] = [];
  made.run('getContentRulesIssues', (list: any[]) => (issues = list));
  return { ...made, issues, panel: made.editor.parentElement!.querySelector<HTMLElement>('.rte-content-rules-panel.show')! };
};
afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('lang');
  vi.restoreAllMocks();
});

describe('sentences and words', () => {
  it('ends a sentence where one ends', () => {
    const count = (text: string) => splitSentences(text).length;
    expect(count('Version 3.5 costs $4.20 today. It works!')).toBe(2);
    expect(count('Dr. Smith met Mr. Jones, i.e. the client. They talked.')).toBe(2);
    expect(count('...')).toBe(0);
  });

  it('finds whole words in any alphabet', () => {
    expect(findPhrase('naïveté is not naïve', 'naïve').map((item) => item.start)).toEqual([15]);
    expect(findPhrase('We use C++ and c++.', 'C++')).toHaveLength(2);
    expect(findPhrase('Click  here now', 'click here')).toHaveLength(1);
    expect(findPhrase('彼は馬鹿だ', '馬鹿')).toHaveLength(1);
  });

  it('gives no English score to other languages', () => {
    expect(readingEase('The cat sat.', 1, '')).toBeGreaterThan(100);
    expect(readingEase('Der Hund schläft.', 1, 'de')).toBeNull();
    expect(readingEase('Собака спит дома.', 1, '')).toBeNull();
  });
});

describe('an audit', () => {
  it('does not run headings and list items into one sentence', async () => {
    const item = '<li>one two three four five six</li>';
    const { issues } = await audit(`<h2>A heading of five words</h2><ul>${item.repeat(5)}</ul>`, { maxSentenceWords: 10 });
    expect(issues).toEqual([]);
  });

  it('reads a word across formatting and goes to each place it is in', async () => {
    const { issues, panel, editor } = await audit('<p>simply one</p><p>and sim<b>ply</b> two</p>', { bannedWords: ['simply'] });
    expect(issues).toHaveLength(2);
    panel.querySelectorAll<HTMLElement>('[data-action="focus-issue"]')[1].click();
    expect(getSelection()!.toString()).toBe('simply');
    expect(editor.lastElementChild!.contains(getSelection()!.anchorNode)).toBe(true);
  });

  it('does not give a score to text that is not English', async () => {
    const summary = ({ panel }: Awaited<ReturnType<typeof audit>>) => panel.querySelector('.rte-content-rules-summary')!.textContent;
    expect(summary(await audit('<p>Der schnelle braune Fuchs springt \u00fcber den faulen Hund, dann geht er in den Wald und kommt erst am Abend wieder nach Hause, um zu schlafen.</p>', {}))).toContain('not scored');
    expect(summary(await audit('<p>The cat sat on the mat and then it went to the door and out of the house.</p>', {}))).toMatch(/Readability \d/);
  });

  it('leaves code alone', async () => {
    expect((await audit('<pre><code>simply()</code></pre>', { bannedWords: ['simply'] })).issues).toEqual([]);
  });

  it('says when there are more issues than it lists', async () => {
    const { panel } = await audit(`<p>${'simply '.repeat(9)}</p>`, { bannedWords: ['simply'], maxIssues: 3 });
    expect(panel.querySelector('.rte-content-rules-summary')!.textContent).toContain('3+ issues');
  });

  it('keeps going past a broken rule, and reports it', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { issues } = await audit('<p>Text</p>', {
      customRules: [
        { id: 'broken', evaluate: () => { throw new Error('no'); } } as any,
        { id: 'fine', evaluate: () => [{ id: '', ruleId: '', severity: 'info', message: 'found' }] } as any,
      ],
    });
    expect(issues.map((issue) => issue.message)).toEqual(['found']);
    expect(log).toHaveBeenCalled();
  });

  it('can be read in a read-only editor', async () => {
    const { editor, run } = testEditor('<p>simply</p>', [ContentRulesPlugin({ bannedWords: ['simply'] })]);
    editor.setAttribute('contenteditable', 'false');
    expect(run('toggleContentRulesPanel', true)).toBe(true);
    await vi.waitFor(() => expect(document.querySelector('.rte-content-rules-list')!.textContent).toContain('simply'));
  });

  it('keeps the rules of two editors apart', async () => {
    const one = await audit('<p>simply obviously</p>', { bannedWords: ['simply'] });
    const two = await audit('<p>simply obviously</p>', { bannedWords: ['obviously'] });
    expect([one.issues[0].message, two.issues[0].message].map((text) => text.match(/"(.*)"/)![1])).toEqual(['simply', 'obviously']);
  });
});
