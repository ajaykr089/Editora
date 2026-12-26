import { afterEach, describe, expect, it, vi } from 'vitest';
import { HistoryPlugin } from '../../../history/src';
import { testEditor } from '../../../shared/__tests__/testEditor';
import { LinkCheckerPlugin, type LinkCheckerPluginOptions, type LinkCheckResult } from '..';

const settle = (ms = 0) => new Promise((done) => setTimeout(done, ms));

async function open(html: string, options?: LinkCheckerPluginOptions) {
  const editor = testEditor(html, [HistoryPlugin(), LinkCheckerPlugin(options)]);
  editor.run('toggleLinkChecker');
  // The panel's code is loaded on first use.
  await vi.waitFor(() => expect(panel()).not.toBeNull(), 10_000);
  await settle();
  return editor;
}
const panel = () => document.querySelector<HTMLElement>('.rte-link-panel')!;
const cards = () => Array.from(panel().querySelectorAll<HTMLElement>('li'));
const kinds = () => cards().map((card) => card.dataset.kind);
const press = (card: HTMLElement, name: string) => {
  const found = Array.from(card.querySelectorAll('button')).find((item) => item.textContent!.startsWith(name));
  if (!found) throw new Error(`No "${name}" in: ${card.textContent}`);
  found.click();
};

afterEach(async () => {
  document.body.replaceChildren();
  await settle();
});

describe('the panel', () => {
  it('lists each wrong address once, the surely wrong ones first', async () => {
    await open('<p><a href="#nowhere">jump</a> <a href="www.example.com">one</a> <a href="www.example.com">two</a> <a href="https://example.com">fine</a></p>');
    expect(kinds()).toEqual(['address', 'anchor']);
    expect(cards()[0].textContent).toContain('“one” and 1 more');
    expect(panel().querySelector('.rte-ui-summary')!.textContent).toBe('2 problems in 4 links');
    expect(panel().querySelector('.rte-docked-footer')!.textContent).toContain('not visited');
  });

  it('puts the suggested address in every link that has the wrong one, as one undo step', async () => {
    const { editor, run } = await open('<p><a href="www.example.com">one</a> <a href="www.example.com">two</a></p>');
    const before = editor.innerHTML;
    const heard = vi.fn();
    editor.addEventListener('input', heard);
    press(cards()[0], 'Use');
    expect(editor.querySelectorAll('a[href="https://www.example.com"]')).toHaveLength(2);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(panel().textContent).toContain('No problems found');
    run('undo');
    expect(editor.innerHTML).toBe(before);
  });

  it('changes an address by hand, but not to nothing or to code', async () => {
    const { editor } = await open('<p><a href="#">one</a></p>');
    const input = panel().querySelector('input')!;
    expect(panel().querySelector(`label[for="${input.id}"]`)!.textContent).toBe('Address');
    for (const wrong of ['', '#', 'javascript:alert(1)']) {
      input.value = wrong;
      press(cards()[0], 'Change');
      expect(input.getAttribute('aria-invalid')).toBe('true');
    }
    input.value = 'https://example.com/';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(editor.innerHTML).toBe('<p><a href="https://example.com/">one</a></p>');
  });

  it('removes a link and keeps its text and formatting', async () => {
    const { editor } = await open('<p>see <a href="">the <b>guide</b></a> now</p>');
    press(cards()[0], 'Remove link');
    expect(editor.innerHTML).toBe('<p>see the <b>guide</b> now</p>');
  });

  it('follows edits, and keeps a half-typed address while the problems stay the same', async () => {
    const { editor } = await open('<p><a href="#a">one</a></p>');
    const input = panel().querySelector('input')!;
    input.value = 'https://exa';
    editor.append(Object.assign(document.createElement('p'), { textContent: 'more' }));
    await settle(450);
    expect(panel().querySelector('input')).toBe(input);
    editor.append(Object.assign(document.createElement('p'), { id: 'a' }));
    await settle(450);
    expect(cards()).toEqual([]);
  });

  it('only shows in a read-only editor', async () => {
    const editor = testEditor('<p><a href="#a">one</a></p>', [LinkCheckerPlugin()]);
    editor.editor.setAttribute('contenteditable', 'false');
    editor.run('toggleLinkChecker');
    await vi.waitFor(() => expect(kinds()).toEqual(['anchor']), 10_000);
    expect(cards()[0].querySelector('input')).toBeNull();
    expect(cards()[0].querySelectorAll('button')).toHaveLength(1);
  });
});

describe('visiting addresses', () => {
  const answers: Record<string, Partial<LinkCheckResult>> = {
    'https://example.com/ok': { status: 'ok' },
    'https://example.com/gone': { status: 'broken', reason: 'not-found' },
    'https://example.com/old': { status: 'moved', location: 'https://example.com/new' },
    'https://example.com/busy': { status: 'unknown', reason: 'site-error' },
  };
  const answer = (urls: string[]) => urls.map((url) => ({ url, status: 'ok', ...answers[url] }) as LinkCheckResult);
  const html = '<p><a href="https://example.com/ok">a</a><a href="https://example.com/gone#x">b</a><a href="https://example.com/old#part">c</a><a href="/busy">d</a><a href="www.example.com">e</a><a href="mailto:a@example.com">f</a></p>';

  it('asks the function for the addresses on the web, once each', async () => {
    const check = vi.fn(async (urls: string[]) => answer(urls));
    const { editor } = await open(html, { check, baseUrl: 'https://example.com' });
    await vi.waitFor(() => expect(kinds()).toEqual(['broken', 'address', 'moved', 'unknown']));
    expect(check).toHaveBeenCalledTimes(1);
    expect(check.mock.calls[0][0]).toEqual(['https://example.com/ok', 'https://example.com/gone', 'https://example.com/old', 'https://example.com/busy']);
    expect(cards()[0].textContent).toContain('the page was not found');
    press(cards()[2], 'Use');
    expect(editor.querySelectorAll('a')[2].getAttribute('href')).toBe('https://example.com/new#part');
    // Only the address that is new is asked about.
    await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(2));
    expect(check.mock.calls[1][0]).toEqual(['https://example.com/new']);
  });

  it('sends them to an endpoint', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => new Response(JSON.stringify({ results: answer(JSON.parse(String(init!.body)).urls) })));
    await open(html, { check: '/api/check-links' });
    await vi.waitFor(() => expect(kinds()).toContain('broken'));
    expect(fetched).toHaveBeenCalledWith('/api/check-links', expect.objectContaining({ method: 'POST', credentials: 'same-origin' }));
    fetched.mockRestore();
  });

  it('says so when it cannot, and tries again only when asked', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const check = vi.fn(async (urls: string[]): Promise<LinkCheckResult[]> => answer(urls));
    check.mockRejectedValueOnce(new Error('offline'));
    await open(html, { check });
    await vi.waitFor(() => expect(panel().textContent).toContain('could not be visited'));
    expect(kinds()).toEqual(['address']);
    expect(check).toHaveBeenCalledTimes(1);
    press(panel(), 'Check again');
    await vi.waitFor(() => expect(kinds()).toContain('broken'));
    error.mockRestore();
  });

  it('stops when the panel is closed', async () => {
    let signal: AbortSignal | undefined;
    const { run } = await open(html, { check: (_urls, options) => ((signal = options.signal), new Promise(() => {})) });
    run('toggleLinkChecker');
    await vi.waitFor(() => expect(panel()).toBeNull());
    expect(signal!.aborted).toBe(true);
  });
});
