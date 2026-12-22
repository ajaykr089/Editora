import { afterEach, describe, expect, it } from 'vitest';
import { testEditor } from '../../../shared/__tests__/testEditor';
import { TranslationWorkflowPlugin, type TranslationWorkflowPluginOptions } from '../TranslationWorkflowPlugin.native';

const make = (html: string, options: TranslationWorkflowPluginOptions = {}) => {
  const made = testEditor(html, [TranslationWorkflowPlugin(options)]);
  const check = () => {
    made.run('runTranslationLocaleValidation');
    let state: any;
    made.run('getTranslationWorkflowState', (value: any) => (state = value));
    return state;
  };
  return { ...made, check, types: () => check().issues.map((issue: any) => issue.type) };
};
afterEach(() => {
  document.body.innerHTML = '';
});

describe('translation workflow', () => {
  it('reports a segment whose text was removed', () => {
    const { editor, check, types } = make('<p>Hello world</p><p>Second</p>');
    check();
    editor.innerHTML = editor.innerHTML.replace('Hello world', '').replace('Second', 'Deuxième');
    expect(types()).toEqual(['missing-target']);
  });

  it('compares a saved translation with the source it is given', () => {
    const { types } = make('<p>Bonjour {{name}}</p><p>Hello</p>', { sourceHtml: '<p>Hello {{name}}</p><p>Hello</p>' });
    expect(types()).toEqual(['untranslated']);
  });

  it('has nothing to compare an added paragraph with', () => {
    const { editor, check, types } = make('<p>Hello</p>');
    check();
    editor.innerHTML = editor.innerHTML.replace('Hello', 'Bonjour');
    editor.insertAdjacentHTML('beforeend', '<p>Ajout</p>');
    expect(types()).toEqual([]);
  });

  it('tells the app about a lock, and follows undo', () => {
    const { editor, run, check } = make('<p>Hello</p>');
    check();
    const before = editor.innerHTML;
    let inputs = 0;
    editor.addEventListener('input', () => (inputs += 1));
    run('toggleTranslationSegmentLock');
    expect(inputs).toBe(1);
    expect(check().segments[0].locked).toBe(true);
    editor.innerHTML = before;
    expect(check().segments[0].locked).toBe(false);
  });

  it('keeps a locked segment when a selection runs over it', () => {
    const { editor, run, check } = make('<p>One</p><p>Two</p><p>Three</p>');
    run('toggleTranslationSegmentLock', { segmentId: check().segments[1].id });
    expect(editor.children[1].getAttribute('data-translation-locked')).toBe('true');
    const range = document.createRange();
    range.setStart(editor.children[0].firstChild!, 1);
    range.setEnd(editor.children[2].firstChild!, 1);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
    const send = (type: string) => !editor.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
    expect(['beforeinput', 'cut', 'paste'].map(send)).toEqual([true, true, true]);
    range.setEnd(editor.children[0].firstChild!, 2);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
    expect(send('beforeinput')).toBe(false);
  });
});
