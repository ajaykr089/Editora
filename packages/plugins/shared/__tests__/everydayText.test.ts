import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackgroundColorPlugin } from '../../background-color/src/BackgroundColorPlugin.native';
import { BoldPlugin } from '../../bold/src/BoldPlugin.native';
import { CapitalizationPlugin } from '../../capitalization/src/CapitalizationPlugin.native';
import { FontFamilyPlugin } from '../../font-family/src/FontFamilyPlugin.native';
import { FontSizePlugin } from '../../font-size/src/FontSizePlugin.native';
import { ItalicPlugin } from '../../italic/src/ItalicPlugin.native';
import { StrikethroughPlugin } from '../../strikethrough/src/StrikethroughPlugin.native';
import { TextColorPlugin } from '../../text-color/src/TextColorPlugin.native';
import { UnderlinePlugin } from '../../underline/src/UnderlinePlugin.native';
import { testEditor } from './testEditor';

const plugins = () => [
  BackgroundColorPlugin(), BoldPlugin(), CapitalizationPlugin(), FontFamilyPlugin(), FontSizePlugin(), ItalicPlugin(),
  StrikethroughPlugin(), TextColorPlugin(), UnderlinePlugin(),
];
let steps: string[];
const open = (html: string) => {
  const made = testEditor(html, plugins());
  made.editor.addEventListener('input', () => steps.push('input'));
  return made;
};

/** jsdom has no execCommand: a stand-in for the toggles, and the plugins' own way for the rest. */
const TAGS: Record<string, string> = { bold: 'b', italic: 'i', underline: 'u', strikeThrough: 'strike' };
beforeEach(() => {
  steps = [];
  (window as any).execEditorCommand = () => { steps.push('history'); };
  (document as any).execCommand = (command: string) => {
    const tag = TAGS[command];
    if (!tag) return false;
    const range = getSelection()!.getRangeAt(0);
    const element = document.createElement(tag);
    element.append(range.extractContents());
    range.insertNode(element);
    range.selectNodeContents(element);
    return true;
  };
});
afterEach(() => {
  document.body.innerHTML = '';
  delete (window as any).execEditorCommand;
  delete (document as any).execCommand;
  vi.restoreAllMocks();
});

describe.each([
  ['toggleBold', 'b'],
  ['toggleItalic', 'i'],
  ['toggleUnderline', 'u'],
  ['toggleStrikethrough', 's'],
])('%s', (command, tag) => {
  it('formats the selected words, keeps them selected and records one step before the app is told', () => {
    const { editor, run, select } = open('<p>one two</p>');
    select('two');
    expect(run(command)).toBe(true);
    expect(editor.innerHTML).toBe(`<p>one <${tag}>two</${tag}></p>`);
    expect(getSelection()!.toString()).toBe('two');
    expect(steps).toEqual(['history', 'input']);
  });
});

describe.each([
  ['setFontSize', '20px', 'font-size: 20px', '30px', 'font-size: 30px'],
  ['setFontFamily', 'Georgia', 'font-family: Georgia', 'Arial', 'font-family: Arial'],
  ['setTextColor', '#ff0000', 'color: rgb(255, 0, 0)', '#0000ff', 'color: rgb(0, 0, 255)'],
  ['setBackgroundColor', '#ffff00', 'background-color: rgb(255, 255, 0)', '#00ff00', 'background-color: rgb(0, 255, 0)'],
])('%s', (command, value, style, other, otherStyle) => {
  it('changes the selected words in one step', () => {
    const { editor, run, select } = open('<p>one two three</p>');
    select('two');
    run(command, value);
    const span = editor.querySelector('span')!;
    expect(span.textContent).toBe('two');
    expect(span.getAttribute('style')).toContain(style);
    expect(editor.textContent).toBe('one two three');
    expect(steps).toEqual(['history', 'input']);
  });

  it('changes part of words that were changed before without touching the rest', () => {
    const { editor, run, select } = open('<p>one two three</p>');
    select('one two three');
    run(command, value);
    select('two');
    run(command, other);
    const styleOf = (text: string) => {
      const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) if ((walker.currentNode as Text).data.includes(text)) return walker.currentNode.parentElement!.getAttribute('style');
    };
    expect(styleOf('two')).toContain(otherStyle);
    expect(styleOf('one')).toContain(style);
    expect(styleOf('three')).toContain(style);
  });

  it('changes nothing without a selection', () => {
    const { editor, run, select } = open('<p>one</p>');
    select('one', true);
    run(command, value);
    expect(editor.innerHTML).toBe('<p>one</p>');
    expect(steps).toEqual([]);
  });
});

describe('one style on words of many kinds', () => {
  const styles = (html: string, from: Node | null = null) => {
    const made = open(html);
    getSelection()!.selectAllChildren(from ?? made.editor);
    made.run('setFontSize', '20px');
    return made;
  };

  it('writes no tags between blocks, and leaves tokens alone', () => {
    const { editor } = styles('<p>a</p><ul>\n<li>b <b>c</b></li></ul><p>d<span class="tag" contenteditable="false">T</span></p>');
    expect(editor.innerHTML).toBe('<p><span style="font-size: 20px;">a</span></p><ul>\n<li><span style="font-size: 20px;">b </span><b><span style="font-size: 20px;">c</span></b></li></ul><p><span style="font-size: 20px;">d</span><span class="tag" contenteditable="false">T</span></p>');
  });

  it('does not pile spans up when all the words change again', () => {
    const made = open('<p>one <b>two</b></p>');
    for (const size of ['20px', '30px', '12px']) {
      getSelection()!.selectAllChildren(made.editor);
      made.run('setFontSize', size);
    }
    expect(made.editor.innerHTML).toBe('<p><span style="font-size: 12px;">one </span><b><span style="font-size: 12px;">two</span></b></p>');
  });

  it('takes over the spans earlier versions wrote', () => {
    const { editor } = styles('<p><span class="rte-text-color" style="color: red; font-size: 9px;">a <i>b</i></span></p>');
    expect(editor.innerHTML).toBe('<p><span class="rte-text-color" style="color: red;"><span style="font-size: 20px;">a </span><i><span style="font-size: 20px;">b</span></i></span></p>');
  });

  it('does nothing in a read-only editor', () => {
    const { editor, run, select } = open('<p>one</p>');
    select('one');
    editor.setAttribute('contenteditable', 'false');
    expect(run('setTextColor', 'red')).toBe(false);
    expect(editor.innerHTML).toBe('<p>one</p>');
  });
});

describe('font size', () => {
  it.each(['7px', '900px', 'huge', '20px; color: red'])('refuses %s', (size) => {
    const { editor, run, select } = open('<p>one</p>');
    select('one');
    expect(run('setFontSize', size)).toBe(false);
    expect(editor.innerHTML).toBe('<p>one</p>');
  });
});

describe('capitalization', () => {
  it.each([
    ['toUpperCase', 'ÉLAN VITAL'],
    ['toLowerCase', 'élan vital'],
    ['toTitleCase', 'Élan Vital'],
  ])('%s changes the words and keeps their formatting', (command, text) => {
    const { editor, run } = open('<p>éLan <b>viTal</b></p>');
    getSelection()!.selectAllChildren(editor.firstElementChild!);
    run(command);
    expect(editor.textContent).toBe(text);
    expect(editor.querySelector('b')!.textContent).toBe(text.split(' ')[1]);
    expect(steps).toEqual(['history', 'input']);
  });
});
