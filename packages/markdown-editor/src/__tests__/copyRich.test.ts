import { describe, expect, it, vi } from 'vitest';
import { copyRichSelection } from '../components/copyRich';
import { markdownToEditorHtml } from '../markdown/markdownToHtml';

const copy = (markdown: string) => {
  document.body.innerHTML = `<div class="md-rich-editor"><div contenteditable="true">${markdownToEditorHtml(markdown, (tex) => `<span>drawn ${tex}</span>`)}</div></div>`;
  const editable = document.querySelector('[contenteditable="true"]')!;
  const range = document.createRange();
  range.selectNodeContents(editable.querySelector('p')!);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  const data: Record<string, string> = {};
  const event = { type: 'copy', target: editable, clipboardData: { setData: (type: string, value: string) => { data[type] = value; } }, preventDefault: vi.fn() };
  copyRichSelection(event as unknown as ClipboardEvent);
  return { data, prevented: event.preventDefault.mock.calls.length > 0 };
};

describe('copying from the rich surface', () => {
  it('copies formulas and references as their markdown', () => {
    const { data, prevented } = copy('a $x_1$ b[^1]\n\n[^1]: n');
    expect(prevented).toBe(true);
    expect(data['text/plain']).toBe('a $x_1$ b[^1]');
    expect(data['text/html']).not.toContain('drawn');
    expect(document.querySelectorAll('.md-rich-editor > *')).toHaveLength(1);
  });

  it('leaves any other copy to the browser', () => {
    expect(copy('a **b**')).toEqual({ data: {}, prevented: false });
  });
});
