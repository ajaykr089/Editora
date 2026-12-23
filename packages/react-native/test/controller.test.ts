import { describe, expect, it, vi } from 'vitest';
import { EditorController } from '../src/controller';
import { INITIAL_STATE, parseFromPage, scriptFor, type ToPage } from '../src/protocol';

function setup() {
  const sent: ToPage[] = [];
  const editor = new EditorController({ html: '<p>a</p>', editable: true, placeholder: '', theme: 'light', autoHeight: false });
  const page = {
    injectJavaScript: (script: string) => {
      new Function('window', script)({ __editora: { receive: (message: ToPage) => sent.push(message) } });
    },
  };
  editor.attach(page);
  return { editor, sent };
}

describe('EditorController', () => {
  it('starts the page, then sends what was asked for before it was ready', () => {
    const { editor, sent } = setup();
    editor.run('bold');
    editor.setHTML('<p>b</p>');
    expect(sent).toEqual([]);
    editor.receive({ type: 'loaded' });
    expect(sent).toEqual([expect.objectContaining({ type: 'init', config: expect.objectContaining({ html: '<p>b</p>' }) })]);
    editor.receive({ type: 'ready' });
    expect(sent.slice(1)).toEqual([{ type: 'command', name: 'bold' }]);
  });

  it('answers getHTML calls each with their own reply', async () => {
    const { editor, sent } = setup();
    editor.receive({ type: 'ready' });
    const first = editor.getHTML();
    const second = editor.getHTML();
    const ids = sent.map((message) => (message as { id: number }).id);
    editor.receive({ type: 'html', id: ids[1], html: 'two' });
    editor.receive({ type: 'html', id: ids[0], html: 'one' });
    expect(await first).toBe('one');
    expect(await second).toBe('two');
  });

  it('rejects a pending getHTML when the view closes', async () => {
    const { editor } = setup();
    editor.receive({ type: 'ready' });
    const pending = editor.getHTML();
    editor.attach(null);
    await expect(pending).rejects.toThrow('closed');
  });

  it('starts again from the last reported text after the system reloads the page', () => {
    const { editor, sent } = setup();
    editor.receive({ type: 'loaded' });
    editor.receive({ type: 'ready' });
    editor.receive({ type: 'change', html: '<p>typed</p>' });
    editor.stop();
    editor.receive({ type: 'loaded' });
    expect(sent.at(-1)).toMatchObject({ type: 'init', config: { html: '<p>typed</p>' } });
  });

  it('tells subscribers about state', () => {
    const { editor } = setup();
    const listener = vi.fn();
    const stop = editor.subscribe(listener);
    editor.receive({ type: 'state', state: { ...INITIAL_STATE, bold: true } });
    expect(editor.getState().bold).toBe(true);
    stop();
    editor.receive({ type: 'state', state: INITIAL_STATE });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('messages', () => {
  it('carry any text through the script unchanged', () => {
    const html = `<p>"quotes" \\ \u2028 \u2029 </script> \${x} 日本語 😀</p>`;
    let got: unknown;
    new Function('window', scriptFor({ type: 'setHTML', html }))({ __editora: { receive: (m: unknown) => (got = m) } });
    expect(got).toEqual({ type: 'setHTML', html });
  });

  it('ignore what is not a message', () => {
    expect(parseFromPage('nope')).toBeNull();
    expect(parseFromPage('null')).toBeNull();
    expect(parseFromPage('{"a":1}')).toBeNull();
  });
});
