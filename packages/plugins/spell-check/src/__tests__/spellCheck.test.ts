import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SpellCheckPlugin, type SpellCheckPluginOptions } from '../index';
import { rangeIn, replaceRange, textRuns } from '../textRuns';

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function mount(html: string): HTMLElement {
  const root = document.createElement('div');
  root.setAttribute('data-editora-editor', '');
  root.innerHTML = `<div class="rte-content" contenteditable="true" spellcheck="true">${html}</div>`;
  document.body.append(root);
  return root.firstElementChild as HTMLElement;
}

async function open(content: HTMLElement, options?: SpellCheckPluginOptions) {
  (SpellCheckPlugin(options).commands as any).toggleSpellCheck({ contentElement: content });
  await vi.waitFor(() => expect(content.parentElement!.querySelector('.rte-spell-panel')).not.toBeNull(), { timeout: 5000 });
  return content.parentElement!.querySelector<HTMLElement>('.rte-spell-panel')!;
}

const words = (panel: HTMLElement) => Array.from(panel.querySelectorAll<HTMLElement>('.rte-spell-item')).map((item) => item.dataset.word);
const row = (panel: HTMLElement, word: string) => panel.querySelector<HTMLElement>(`.rte-spell-item[data-word="${word}"]`)!;
function press(panel: HTMLElement, word: string, label: string): void {
  const item = row(panel, word);
  if (item.dataset.open !== 'true') item.querySelector<HTMLElement>('.rte-spell-toggle')!.click();
  const button = Array.from(item.querySelectorAll<HTMLElement>('.rte-spell-button')).find((candidate) => candidate.textContent === label);
  if (!button) throw new Error(`No "${label}" for ${word}: ${item.textContent}`);
  button.click();
}

const history = vi.fn((..._args: unknown[]) => true);

beforeEach(() => {
  localStorage.clear();
  (window as any).execEditorCommand = history;
});

afterEach(() => {
  document.querySelectorAll<HTMLElement>('.rte-docked-close').forEach((button) => button.click());
  document.body.innerHTML = '';
  history.mockClear();
});

describe('SpellCheckPlugin', () => {
  it('lists the misspelled words and leaves the document as it is', async () => {
    const html = '<p>Ths sentense has a <b>mis</b>take. And teh same agian: teh.</p><p>All good here.</p>';
    const content = mount(html);
    const panel = await open(content);
    expect(words(panel)).toEqual(['Ths', 'sentense', 'teh', 'agian']);
    expect(row(panel, 'teh').textContent).toContain('2 times');
    expect(content.innerHTML).toBe(html);
    expect(content.getAttribute('spellcheck')).toBe('false');

    (SpellCheckPlugin().commands as any).toggleSpellCheck({ contentElement: content });
    await tick();
    expect(document.querySelector('.rte-spell-panel')).toBeNull();
    expect(content.getAttribute('spellcheck')).toBe('true');
    expect(content.innerHTML).toBe(html);
  });

  it('replaces every occurrence as one undo step, keeps formatting and tells the host', async () => {
    const content = mount('<p>See <a href="/x">teh <i>report</i></a> and <b>teh</b> note.</p>');
    const input = vi.fn();
    content.addEventListener('input', input);
    const panel = await open(content);
    const before = content.innerHTML;
    press(panel, 'teh', 'the');
    expect(content.innerHTML).toBe('<p>See <a href="/x">the <i>report</i></a> and <b>the</b> note.</p>');
    expect(input).toHaveBeenCalledTimes(1);
    expect(history).toHaveBeenCalledTimes(1);
    expect(history).toHaveBeenCalledWith('recordDomTransaction', content, before, content.innerHTML);
    expect(panel.querySelector<HTMLElement>('.rte-spell-none')!.hidden).toBe(false);
  });

  it('skips code, locked pieces, merge tags, deleted text and other languages, but checks inserted text', async () => {
    const content = mount(
      '<p><code>teh</code> <span contenteditable="false">agian</span> <span class="rte-merge-tag">nmae</span> <span lang="fr">bonjuor</span> ' +
        '<span data-track-change="delete" contenteditable="false">wrnog</span> <span data-track-change="insert" contenteditable="false">reprot</span></p><pre>funciton</pre>',
    );
    expect(words(await open(content))).toEqual(['reprot']);
  });

  it('ignores a word for as long as it is open, and remembers an added one', async () => {
    const content = mount('<p>frobnicate the wibbles</p>');
    const onAddWord = vi.fn();
    let panel = await open(content, { onAddWord });
    press(panel, 'frobnicate', 'Ignore');
    expect(words(panel)).toEqual(['wibbles']);
    press(panel, 'wibbles', 'Add to dictionary');
    expect(onAddWord).toHaveBeenCalledWith('wibbles');
    expect(JSON.parse(localStorage.getItem('rte-custom-dictionary')!)).toEqual(['wibbles']);
    expect(history).not.toHaveBeenCalled();
    panel.querySelector<HTMLElement>('.rte-docked-close')!.click();
    panel = await open(content);
    expect(words(panel)).toEqual(['frobnicate']);
  });

  it('accepts words given in the options, in any case and with a possessive', async () => {
    expect(words(await open(mount('<p>the acmebot and the acmebot’s twin, acmebto</p>'), { words: ['AcmeBot'] }))).toEqual(['acmebto']);
  });

  it('loads another dictionary, and says so when it cannot', async () => {
    const panel = await open(mount('<p>der Hund leuft</p>'), { language: 'de', dictionary: async () => ['der', 'Hund', 'läuft'] });
    expect(words(panel)).toEqual(['leuft']);
    const content = mount('<p>x</p>');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    (SpellCheckPlugin({ dictionary: () => Promise.reject(new Error('offline')) }).commands as any).toggleSpellCheck({ contentElement: content });
    await vi.waitFor(() => expect(error).toHaveBeenCalled());
    expect(content.parentElement!.querySelector('.rte-spell-panel')).toBeNull();
    error.mockRestore();
  });

  it('follows changes to the text', async () => {
    const content = mount('<p>fine</p>');
    const panel = await open(content);
    expect(words(panel)).toEqual([]);
    content.querySelector('p')!.textContent = 'not fnie';
    await tick(450);
    expect(words(panel)).toEqual(['fnie']);
  });

  it('offers no replacement in a read-only editor', async () => {
    const content = mount('<p>teh</p>');
    content.setAttribute('contenteditable', 'false');
    const panel = await open(content);
    row(panel, 'teh').querySelector<HTMLElement>('.rte-spell-toggle')!.click();
    expect(Array.from(row(panel, 'teh').querySelectorAll('.rte-spell-button')).map((button) => button.textContent)).toEqual(['Ignore', 'Add to dictionary']);
  });

  it('keeps two editors apart', async () => {
    const one = mount('<p>teh</p>');
    const two = mount('<p>agian</p>');
    expect(words(await open(one))).toEqual(['teh']);
    expect(words(await open(two))).toEqual(['agian']);
    expect(document.querySelectorAll('.rte-spell-panel')).toHaveLength(2);
  });
});

describe('text runs', () => {
  it('reads a word that is spread over several elements as one, and blocks as separate', () => {
    const content = mount('<p>mis<b>ta<i>k</i></b>e<br>next</p><ul><li>one</li><li>two<ul><li>three</li></ul></li></ul>');
    expect(textRuns(content, 'en').map((run) => run.text)).toEqual(['mistake', 'next', 'one', 'two', 'three']);
  });

  it('replaces a spread word in the formatting of its first letter, leaving nothing empty', () => {
    const content = mount('<p>a re<b>ci<i>ev</i></b>e b</p>');
    const [run] = textRuns(content, 'en');
    replaceRange(rangeIn(run, 2, 9), 'receive');
    expect(content.innerHTML).toBe('<p>a receive b</p>');
  });
});
