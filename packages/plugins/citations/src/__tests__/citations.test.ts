import { afterEach, describe, expect, it, vi } from 'vitest';
import { testEditor } from '../../../shared/__tests__/testEditor';
import { CitationsPlugin, type CitationRecord, type CitationStyle } from '../CitationsPlugin.native';
import { bibliographyEntry, labelCitations, sortForBibliography } from '../format';

const article: CitationRecord = { id: 'a', author: 'Smith, Jane Ann; Doe, Alex', year: '2020', title: 'On paper', source: 'Journal of Paper, 4(2)', url: 'https://doi.org/10.1000/x1' };
const book: CitationRecord = { id: 'b', author: 'World Health Organization', title: 'Health' };
const written = (record: CitationRecord, style: CitationStyle) =>
  bibliographyEntry(record, style, labelCitations([record], style).year.get(record.id)!).map((part) => (part.italic ? `*${part.text}*` : part.text)).join('');
const inline = (records: CitationRecord[], style: CitationStyle) => Array.from(labelCitations(records, style).inline.values());

const make = (html = '<p>Text here</p>') => {
  const made = testEditor(html, [CitationsPlugin()]);
  made.select('here', true);
  return made;
};
afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('styles', () => {
  it('writes APA', () => {
    expect(written(article, 'apa')).toBe('Smith, J. A., & Doe, A. (2020). On paper. *Journal of Paper, 4(2)*. https://doi.org/10.1000/x1');
    expect(written(book, 'apa')).toBe('World Health Organization. (n.d.). *Health*.');
    expect(inline([article, book], 'apa')).toEqual(['(Smith & Doe, 2020)', '(World Health Organization, n.d.)']);
  });

  it('writes MLA: no year in the text', () => {
    expect(written(article, 'mla')).toBe('Smith, Jane Ann, and Alex Doe. “On paper.” *Journal of Paper, 4(2)*, 2020, https://doi.org/10.1000/x1.');
    expect(written(book, 'mla')).toBe('World Health Organization. *Health*.');
    expect(inline([article], 'mla')).toEqual(['(Smith and Doe)']);
  });

  it('writes Chicago author-date: the year after the author', () => {
    expect(written(article, 'chicago')).toBe('Smith, Jane Ann, and Alex Doe. 2020. “On paper.” *Journal of Paper, 4(2)*. https://doi.org/10.1000/x1.');
    expect(inline([article], 'chicago')).toEqual(['(Smith and Doe 2020)']);
  });

  it('tells two works of one author apart', () => {
    const second = { ...article, id: 'c', title: 'About ink' };
    expect(inline([article, second], 'apa').sort()).toEqual(['(Smith & Doe, 2020a)', '(Smith & Doe, 2020b)']);
    expect(inline([article, second], 'mla').sort()).toEqual(['(Smith and Doe, “About ink”)', '(Smith and Doe, “On paper”)']);
  });

  it('shortens many authors and sorts the list', () => {
    const many = { ...article, author: 'Zed, A.; Yo, B.; Xi, C.; Wu, D.' };
    expect((['apa', 'mla', 'chicago'] as const).map((style) => inline([many], style)[0])).toEqual(['(Zed et al., 2020)', '(Zed et al.)', '(Zed et al. 2020)']);
    expect(sortForBibliography([many, book, article]).map((record) => record.id)).toEqual(['a', 'b', 'a']);
  });
});

describe('in a document', () => {
  const style = (editor: HTMLElement) => editor.querySelector('.rte-citation-ref')!.textContent;

  it('tells the app about a change of style, which undo and a saved document keep', () => {
    const { editor, run } = make();
    run('insertCitation', article);
    expect(editor.querySelector('.rte-citation-item em')!.textContent).toBe('Journal of Paper, 4(2)');
    const apa = editor.innerHTML;
    const onInput = vi.fn();
    editor.addEventListener('input', onInput);
    run('setCitationStyle', 'mla');
    expect(onInput).toHaveBeenCalled();
    expect(style(editor)).toBe('(Smith and Doe)');
    const saved = editor.innerHTML;
    editor.innerHTML = apa;
    run('refreshCitations');
    expect(style(editor)).toBe('(Smith & Doe, 2020)');

    const reopened = make(`<p>Text here</p>${saved}`);
    reopened.run('refreshCitations');
    expect(style(reopened.editor)).toBe('(Smith and Doe)');
  });

  it('updates the list, and the app, when a citation is deleted by typing', () => {
    vi.useFakeTimers();
    const { editor, run } = make();
    run('insertCitation', article);
    editor.querySelector('.rte-citation-ref')!.remove();
    const saved: string[] = [];
    editor.addEventListener('input', () => saved.push(editor.innerHTML));
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(2000);
    expect(saved[saved.length - 1]).not.toContain('Journal of Paper');
    expect(saved.length).toBeLessThan(4);
  });

  it('deletes a citation with Backspace right after it, and only letters further on', () => {
    const { editor, run } = make();
    run('insertCitation', article);
    editor.normalize();
    const text = editor.querySelector('p > :not(br)')!.nextSibling as Text;
    const backspace = (offset: number) => {
      getSelection()!.collapse(text, offset);
      const event = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true });
      editor.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(text.data).toContain('here');
    expect(backspace(text.data.length)).toBe(false);
    expect(editor.querySelector('p')!.children).toHaveLength(1);
    expect(backspace(0)).toBe(true);
    expect(editor.querySelector('p')!.children).toHaveLength(0);
  });

  it('writes a DOI as its address', () => {
    const { editor, run } = make();
    run('insertCitation', { ...article, url: 'doi:10.1000/x1' });
    expect(editor.textContent).toContain('https://doi.org/10.1000/x1');
  });

  it('changes nothing in a read-only editor', () => {
    const { editor, run } = make();
    run('insertCitation', article);
    editor.setAttribute('contenteditable', 'false');
    const before = editor.innerHTML;
    run('cycleCitationStyle');
    run('setCitationStyle', 'mla');
    run('refreshCitations');
    expect(editor.innerHTML).toBe(before);
  });

  it('keeps two editors apart, and brings a deleted citation back', () => {
    const one = make();
    const two = make();
    one.run('insertCitation', article);
    two.run('setCitationStyle', 'mla');
    two.run('insertCitation', { ...book, id: '' });
    expect([style(one.editor), style(two.editor)]).toEqual(['(Smith & Doe, 2020)', '(World Health Organization)']);
    one.run('deleteCitation', 'a');
    expect(one.editor.querySelector('.rte-citation-ref, section')).toBeNull();
    one.select('here', true);
    one.run('insertRecentCitation', 'a');
    expect(style(one.editor)).toBe('(Smith & Doe, 2020)');
  });
});
