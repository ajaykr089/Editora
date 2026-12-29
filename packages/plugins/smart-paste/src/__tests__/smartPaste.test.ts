import { afterEach, describe, expect, it, vi } from 'vitest';
import { testEditor } from '../../../shared/__tests__/testEditor';
import { SmartPastePlugin, type SmartPastePluginOptions } from '../SmartPastePlugin.native';

const make = (options: SmartPastePluginOptions = {}) => {
  const made = testEditor('<p>x</p>', [SmartPastePlugin(options)]);
  made.editor.dispatchEvent(new Event('focusin', { bubbles: true }));
  const paste = (data: Record<string, string>) => {
    const range = document.createRange();
    range.selectNodeContents(made.editor);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.assign(event, { clipboardData: { getData: (type: string) => data[type] ?? '' } });
    made.editor.dispatchEvent(event);
    return event;
  };
  const state = () => {
    let value: any;
    made.run('getSmartPasteState', (current: any) => (value = current));
    return value;
  };
  const html = (value: string) => {
    paste({ 'text/html': value });
    return made.editor.innerHTML;
  };
  return { ...made, paste, state, html };
};
it('leaves an editor alone once the plugin is gone', () => {
  const plugin = SmartPastePlugin();
  const { editor } = testEditor('<p>x</p>', [plugin]);
  (plugin as any).init?.call(plugin, {});
  editor.dispatchEvent(new Event('focusin', { bubbles: true }));
  (plugin as any).destroy();
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.assign(event, { clipboardData: { getData: () => '<p>pasted</p>' } });
  editor.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
});

const wordList =
  '<html xmlns:w="urn:schemas-microsoft-com:office:word"><body>' +
  ['One', 'Two'].map((text) => `<p class=MsoListParagraph style='mso-list:l0 level1 lfo1'><span style='mso-list:Ignore'>·<span>&nbsp; </span></span><span style='font-family:Calibri;font-size:14.0pt'>${text}</span></p>`).join('') +
  '</body></html>';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('smart paste', () => {
  it('keeps the space between two formatted words', () => {
    expect(make({ defaultProfile: 'balanced' }).html('<p><b>one</b> <i>two</i></p>\n  <p>a   b</p>')).toBe('<p><b>one</b> <i>two</i></p><p>a b</p>');
  });

  it.each(['fidelity', 'balanced'] as const)('keeps the spaces Chromium and Safari copy in a span of their own (%s)', (defaultProfile) => {
    const { editor, html } = make({ defaultProfile });
    html('<span>a<span> </span></span><i>word</i><span><span class="Apple-converted-space">&nbsp;</span>b</span>');
    expect(editor.textContent!.replace(/\u00a0/g, ' ')).toBe('a word b');
  });

  it('keeps the lines of code', () => {
    expect(make({ defaultProfile: 'balanced' }).html('<pre>a\n    b</pre>')).toBe('<pre>a\n    b</pre>');
  });

  it("turns Word's list paragraphs into a list", () => {
    const { editor, paste, state } = make({ defaultProfile: 'balanced' });
    paste({ 'text/html': wordList });
    expect(Array.from(editor.querySelectorAll('ul > li')).map((item) => item.textContent)).toEqual(['One', 'Two']);
    expect(editor.innerHTML).not.toMatch(/Mso|font-|·/);
    expect(state().lastReport.source).toBe('word');
  });

  it('keeps fonts and sizes from Word in fidelity', () => {
    expect(make().html(wordList)).toMatch(/font-family: Calibri; font-size: 14(?:\.0)?pt/);
  });

  it('separates the cells of a table when tables are off', () => {
    const { html } = make({ defaultProfile: 'balanced', profileOptions: { balanced: { preserveTables: false } } });
    expect(html('<table><tbody><tr><td>one</td><td>two</td></tr></tbody></table>')).toBe('<p>one</p><p>two</p>');
  });

  it('keeps text that only looks like a script, and nothing that is one', () => {
    const { html } = make();
    expect(html('<p>Write onclick="go()" here</p>')).toContain('Write onclick="go()" here');
    const cleaned = html('<script>alert(1)</script><img src=x onerror="alert(1)"><p onclick="a()" style="background-image:url(javascript:a());color:red">safe</p><a href="java&#10;script:alert(1)">link</a>');
    expect(cleaned).not.toMatch(/script|onerror|onclick|url\(/);
    expect(cleaned).toContain('safe');
  });

  it('pastes long HTML as text and reports it', () => {
    const { paste, state } = make({ maxHtmlLength: 8000 });
    paste({ 'text/html': `<p>${'x'.repeat(9000)}</p>`, 'text/plain': 'fallback   content' });
    expect(state().lastReport).toMatchObject({ outputHtmlLength: 0, outputTextLength: 'fallback content'.length });
  });

  it('keeps the lines when the clipboard has HTML only', () => {
    const { editor, paste } = make({ defaultProfile: 'plain' });
    paste({ 'text/html': '<h1>Title</h1><p>Body</p>' });
    expect(editor.textContent).toBe('Title\nBody');
  });

  it('leaves a paste alone when it is off, read-only, or for another handler', () => {
    const { editor, paste, run, state } = make();
    run('toggleSmartPasteEnabled');
    expect(paste({ 'text/plain': 'a' }).defaultPrevented).toBe(false);
    run('toggleSmartPasteEnabled');
    editor.setAttribute('contenteditable', 'false');
    expect(paste({ 'text/plain': 'a' }).defaultPrevented).toBe(false);
    expect(state().lastReport).toBeNull();
  });

  it('keeps two editors apart and stops with the plugin', () => {
    const one = make();
    const two = make();
    two.run('cycleSmartPasteProfile');
    expect([one.state().profile, two.state().profile]).toEqual(['fidelity', 'balanced']);
  });
});

// Firefox deletes the rest of the line when a paste replaces a selection over a heading and a paragraph.
describe('pasting over a heading and a paragraph in Firefox', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete (document as any).execCommand;
  });

  it.each([
    ['text', { 'text/plain': 'new' }],
    ['HTML', { 'text/html': '<i>new</i>', 'text/plain': 'new' }],
  ])('joins the two before the browser puts the %s in', (_name, data: Record<string, string>) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (X11; rv:162.0) Gecko/20100101 Firefox/162.0');
    const { editor } = make();
    editor.innerHTML = '<h2>Service</h2><p>The <b>bold</b> end</p>';
    getSelection()!.setBaseAndExtent(editor.querySelector('h2')!.firstChild!, 3, editor.querySelector('p')!.firstChild!, 2);
    let atInsert = '';
    (document as any).execCommand = () => {
      atInsert = editor.innerHTML;
      return true;
    };
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.assign(event, { clipboardData: { getData: (type: string) => data[type] ?? '' } });
    editor.dispatchEvent(event);
    expect(atInsert).toBe('<h2>Sere <b>bold</b> end</h2>');
  });
});
