import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CommentsPlugin } from '../CommentsPlugin.native';
import { COMMENTS_CSS } from '../styles';

// Once the comment field has the focus, the selection is gone and nothing showed which text the new comment was
// for. The composer's range is now painted with the CSS Custom Highlight API while the form is open.

class FakeHighlight {
  ranges: Range[];
  constructor(...ranges: Range[]) {
    this.ranges = ranges;
  }
}

let registry: Map<string, FakeHighlight>;
let root: HTMLElement;
let content: HTMLElement;
let plugin: ReturnType<typeof CommentsPlugin>;

const ctx = () => ({ editorElement: root, contentElement: content }) as never;
const panel = () => root.querySelector('.rte-comments-panel') as HTMLElement;
const pending = () => registry.get('editora-comment-pending')?.ranges.map((range) => range.toString()) ?? [];

function select(text: string): void {
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const at = node.textContent!.indexOf(text);
    if (at < 0) continue;
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + text.length);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    return;
  }
  throw new Error(`no "${text}"`);
}

function startComment(text: string): void {
  select(text);
  plugin.commands?.addComment?.(undefined, ctx());
}

beforeEach(() => {
  registry = new Map();
  (globalThis as any).CSS = { highlights: registry };
  (window as any).Highlight = FakeHighlight;
  HTMLElement.prototype.scrollIntoView = () => {};
  document.body.innerHTML =
    '<div class="rte-editor"><div class="rte-content" contenteditable="true"><p>Alpha beta gamma delta</p></div></div>';
  root = document.querySelector('.rte-editor') as HTMLElement;
  content = document.querySelector('.rte-content') as HTMLElement;
  plugin = CommentsPlugin();
  plugin.commands?.toggleComments?.(undefined, ctx());
});

afterEach(() => {
  plugin.destroy?.();
  window.getSelection()?.removeAllRanges();
  document.body.innerHTML = '';
  delete (globalThis as any).CSS;
  delete (window as any).Highlight;
});

describe('the text a new comment is on', () => {
  it('stays marked while the form is open, after the selection is gone', () => {
    startComment('beta gamma');
    window.getSelection()!.removeAllRanges();
    expect(pending()).toEqual(['beta gamma']);
    // Nothing is added to the document for it.
    expect(content.innerHTML).toBe('<p>Alpha beta gamma delta</p>');
  });

  it('is unmarked when the comment is posted, which anchors it instead', () => {
    startComment('beta gamma');
    const field = panel().querySelector<HTMLTextAreaElement>('.new-comment-textarea')!;
    field.value = 'Rephrase';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    (panel().querySelector('.rte-comment-composer') as HTMLFormElement).requestSubmit();
    expect(pending()).toEqual([]);
    expect(content.querySelector('.rte-comment-anchor')!.textContent).toBe('beta gamma');
  });

  it('is unmarked on Cancel, on switching to a note, and while the panel is closed', () => {
    startComment('beta');
    (panel().querySelector('.rte-comment-composer .rte-comment-btn.ghost') as HTMLButtonElement).click();
    expect(pending()).toEqual([]);

    startComment('gamma');
    (panel().querySelector('.rte-comment-composer .rte-comment-selection button') as HTMLButtonElement).click();
    expect(pending()).toEqual([]);

    startComment('delta');
    expect(pending()).toEqual(['delta']);
    plugin.commands?.toggleComments?.(undefined, ctx());
    expect(pending()).toEqual([]);
  });

  it('is not marked for a note about the whole document', () => {
    window.getSelection()!.removeAllRanges();
    plugin.commands?.addComment?.(undefined, ctx());
    expect(panel().querySelector('.rte-comment-composer')).not.toBeNull();
    expect(registry.has('editora-comment-pending')).toBe(false);
  });

  it('has a style, with a forced-colors fallback', () => {
    expect(COMMENTS_CSS).toContain('::highlight(editora-comment-pending)');
    expect(COMMENTS_CSS).toMatch(/forced-colors: active\)\s*\{\s*::highlight\(editora-comment-pending\)/);
  });

  it('does nothing without the Highlight API', () => {
    delete (globalThis as any).CSS;
    delete (window as any).Highlight;
    expect(() => startComment('beta')).not.toThrow();
    expect(panel().querySelector('.rte-comment-composer .rte-comment-selection')!.textContent).toBe('beta');
  });
});
