import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VersionDiffPlugin, type VersionDiffPluginOptions } from '../VersionDiffPlugin.native';

const find = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(`.rte-version-diff-overlay ${selector}`);
const all = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(`.rte-version-diff-overlay ${selector}`));
const texts = (selector: string) => all(selector).map((node) => node.textContent);
const buttonNamed = (name: string) => all('button').find((node) => node.textContent === name || node.getAttribute('aria-label') === name)!;

let plugin: ReturnType<typeof VersionDiffPlugin>;
let content: HTMLElement;

async function open(before: string, after: string, options: VersionDiffPluginOptions = {}, args: object = {}) {
  document.body.innerHTML = `<div class="editora-editor"><div class="editora-content" contenteditable="true">${after}</div></div>`;
  content = document.querySelector('.editora-content')!;
  plugin = VersionDiffPlugin({ baselineHtml: before, ...options });
  plugin.init?.({} as never);
  (plugin.commands as any).openVersionDiff(args, { contentElement: content });
  await vi.waitFor(() => expect(find('.rte-version-diff-summary')?.textContent).toBeTruthy());
}

describe('version diff dialog', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    document.querySelector('.rte-version-diff-overlay')?.remove();
    plugin.destroy?.();
    vi.restoreAllMocks();
  });

  it('marks added, removed and reformatted text, and says what changed', async () => {
    await open('<p>Pay in 30 days please</p>', '<p>Pay in 14 days <b>please</b></p>');
    expect(texts('ins')).toEqual(['14']);
    expect(texts('del')).toEqual(['30']);
    expect(texts('mark')).toEqual(['please']);
    expect(texts('.rte-version-diff-notes li')).toEqual(['\u201cplease\u201d: Bold added']);
    expect(find('.rte-version-diff-summary')!.textContent).toBe('2 changes \u00b7 1 word added \u00b7 1 word removed');
  });

  it('shows both versions side by side', async () => {
    await open('<p>Old text here</p>', '<p>New text here</p><p>Extra</p>');
    find('[data-tab="side"]')!.click();
    expect(texts('[data-side="baseline"]')).toEqual(['Old text here', '']);
    expect(texts('[data-side="current"]')).toEqual(['New text here', 'Extra']);
    expect(find('[data-tab="side"]')!.getAttribute('aria-selected')).toBe('true');
  });

  it('shows each side with the formatting it had', async () => {
    await open('<h2>Terms and more</h2><p>pay <i>now</i> <img src="/a.png" alt="Old"></p>', '<h3>Terms and more</h3><p>pay <b>now</b> <img src="/a.png" alt="New"></p>');
    find('[data-tab="side"]')!.click();
    const side = (name: string) => all(`[data-side="${name}"]`);
    expect(side('baseline')[0].querySelector('[data-kind="Heading 2"]')).toBeTruthy();
    expect(side('baseline')[1].querySelector('em')!.textContent).toBe('now');
    expect(side('baseline')[1].querySelector('strong')).toBeNull();
    expect(side('baseline')[1].textContent).toContain('Image: Old');
    expect(side('current')[0].querySelector('[data-kind="Heading 3"]')).toBeTruthy();
    expect(side('current')[1].querySelector('strong')!.textContent).toBe('now');
    expect(side('current')[1].textContent).toContain('Image: New');
  });

  it('steps through the changes and hides the rest', async () => {
    await open('<p>a one</p><p>same</p><p>b two</p>', '<p>a 1</p><p>same</p><p>b 2</p>');
    buttonNamed('Next change').click();
    buttonNamed('Next change').click();
    expect(find('[data-current="true"]')!.textContent).toBe('b two2');
    expect(find('.rte-version-diff-position')!.textContent).toBe('2 of 2');
    buttonNamed('Next change').click();
    expect(find('.rte-version-diff-position')!.textContent).toBe('1 of 2');
    find<HTMLInputElement>('.rte-version-diff-only-changes')!.click();
    expect(find('.rte-version-diff-body')!.classList.contains('rte-version-diff-only')).toBe(true);
  });

  it('never lets an earlier version bring HTML of its own into the page', async () => {
    await open('<p>x</p><img src="javascript:alert(1)" onerror="window.hacked=1" alt="&lt;b&gt;">', '<p>x &lt;img src=y onerror=window.hacked=1&gt;</p>');
    expect(all('img')).toHaveLength(0);
    expect((window as any).hacked).toBeUndefined();
  });

  it('says when a version cannot be loaded, and tries again', async () => {
    const getBaselineHtml = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue('<p>From the server</p>');
    await open('', '<p>From the server today</p>', { getBaselineHtml });
    expect(find('.rte-version-diff-empty')!.textContent).toContain('could not be loaded');
    buttonNamed('Try again').click();
    await vi.waitFor(() => expect(texts('ins')).toEqual([' today']));
  });

  it('says so when only the HTML is different, instead of claiming the versions are the same', async () => {
    await open('<p><b>a</b></p>', '<p><strong>a</strong></p>');
    expect(find('.rte-version-diff-empty')!.textContent).toContain('how the HTML is written');
  });

  it('does not change the document, and gives the focus back on Escape', async () => {
    await open('<p>a</p>', '<p>b</p>');
    const before = content.innerHTML;
    expect(find('.rte-version-diff-dialog')!.contains(document.activeElement)).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.rte-version-diff-overlay')).toBeNull();
    expect(document.activeElement).toBe(content);
    expect(content.innerHTML).toBe(before);
  });
});
