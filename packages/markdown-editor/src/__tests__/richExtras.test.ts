import { describe, expect, it } from 'vitest';
import { htmlToMarkdown } from '../markdown/htmlToMarkdown';
import { markdownToEditorHtml, markdownToPreviewHtml } from '../markdown/markdownToHtml';

const renderMath = (tex: string, display: boolean) => `<span class="k">${display ? 'D' : 'I'}:${tex.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`;
const throughEditor = (markdown: string) => htmlToMarkdown(markdownToEditorHtml(markdown));
const throughMath = (markdown: string) => htmlToMarkdown(markdownToEditorHtml(markdown, renderMath), { math: true });
const dom = (html: string) => {
  const host = document.createElement('div');
  host.innerHTML = html;
  return host;
};

describe('footnotes in the rich surface', () => {
  const documents: Record<string, string> = {
    'a reference and its note': 'Text[^1] goes on.\n\n[^1]: The note.',
    'a named note with formatting': 'Text[^my-note].\n\n[^my-note]: Some **bold** and [a link](https://e.com).',
    'notes written as a list': 'a[^1] b[^2]\n\n[^1]: One.\n[^2]: Two.',
    'a note between paragraphs': 'a[^1]\n\n[^1]: One.\n\nMore text.',
    'a note of several paragraphs': 'a[^1]\n\n[^1]: One.\n\n    Two.\n[^2]: Other.',
    'a note with a list and code': 'a[^1]\n\n[^1]: One.\n\n    - x\n    - y\n\n    ```js\n    a\n\n      b\n    ```',
    'a note that refers to a note': 'a[^1]\n\n[^1]: See[^2].\n[^2]: Two.',
    'references in a list, table and heading': '# T[^1]\n\n- a[^1]\n\n| h[^1] |\n| --- |\n| c[^1] |\n\n[^1]: n',
    'a note nobody refers to': 'a\n\n[^1]: n',
    'an empty note': 'a[^1]\n\n[^1]:',
    'a label with odd characters': 'a[^a > "b" & 50%]\n\n[^a > "b" & 50%]: n',
  };
  for (const [name, markdown] of Object.entries(documents)) {
    it(`leaves ${name} unchanged`, () => expect(throughEditor(markdown)).toBe(markdown));
  }

  it('reads a reference without a note as text, as the preview does', () => {
    expect(markdownToEditorHtml('a[^9]')).not.toContain('data-md-ref');
    expect(dom(markdownToPreviewHtml(throughEditor('a[^9]'))).textContent!.trim()).toBe('a[^9]');
  });

  it('keeps the labels of one document out of the next', () => {
    markdownToEditorHtml('a[^1]\n\n[^1]: n');
    expect(markdownToEditorHtml('a[^1]')).not.toContain('data-md-ref');
  });

  it('takes a reference typed as text when there is a note for it, and not one that was escaped', () => {
    const note = markdownToEditorHtml('[^1]: n');
    expect(htmlToMarkdown(`<p>a[^1] b[^2]</p>${note}`)).toBe('a[^1] b\\[^2\\]\n\n[^1]: n');
    expect(throughEditor('a\\[^1\\]\n\n[^1]: n')).toBe('a\\[^1\\]\n\n[^1]: n');
  });

  it('writes edits to a note back', () => {
    const host = dom(markdownToEditorHtml('a[^1]\n\n[^1]: n'));
    host.querySelector('[data-md-note] p')!.textContent = 'changed *text*';
    expect(htmlToMarkdown(host.innerHTML)).toBe('a[^1]\n\n[^1]: changed \\*text\\*');
  });

  it('ignores a label that could not be one', () => {
    expect(htmlToMarkdown('<p>a<sup data-md-ref="x%5D%0A%23%20h">1</sup></p>')).toBe('a<sup>1</sup>');
    expect(htmlToMarkdown('<div data-md-note="%E0%A4%A"><p>b</p></div>')).toBe('b');
  });
});

describe('math in the rich surface', () => {
  const documents: Record<string, string> = {
    'inline math': 'Take $\\frac{a_1 * b}{c}$ and $x < y > z$.',
    'display math in a paragraph': 'So $$a_1 * b_2 * c$$ holds.',
    'display math over two lines': 'So $$a\nb$$ holds.',
    'a math block': 'a\n\n$$\n\\begin{aligned}\na &= b \\\\\nc &= d\n\\end{aligned}\n$$\n\nb',
    'a math block at the end': 'a\n\n$$\nx\n$$',
    'math in a table': '| a |\n| --- |\n| $\\|x\\|$ |',
    'math in a list, quote and heading': '# On $a_1$\n\n- $b_1$\n\n  $$\n  c\n  $$\n\n> $d*e*f$',
    'bold math': '**$x_1$**',
    'math in a note': 'a[^1]\n\n[^1]: $x_1 * y$',
    'dollar signs that are not math': 'It costs $5 or $6, or \\$a\\$ at most.',
    'dollar signs in code': '`$a$`\n\n```sh\necho $a $b\n```',
  };
  for (const [name, markdown] of Object.entries(documents)) {
    it(`leaves ${name} unchanged`, () => expect(throughMath(markdown)).toBe(markdown));
  }

  it('shows formulas typeset, as one uneditable piece with a name', () => {
    const formula = dom(markdownToEditorHtml('a $x > "y"$', renderMath)).querySelector('[data-md-tex]')!;
    expect(formula.textContent).toBe('I:x > "y"');
    expect(formula.getAttribute('contenteditable')).toBe('false');
    expect(formula.getAttribute('aria-label')).toBe('x > "y"');
  });

  it('shows and keeps a formula the typesetter rejects', () => {
    const broken = () => {
      throw new Error('no');
    };
    for (const markdown of ['a $\\bad{$ b', '$$\n\\bad{\n$$']) {
      const html = markdownToEditorHtml(markdown, broken);
      expect(dom(html).textContent).toContain('\\bad{');
      expect(htmlToMarkdown(html, { math: true })).toBe(markdown);
      const empty = markdownToEditorHtml(markdown, () => '<script>1</script>');
      expect(htmlToMarkdown(empty, { math: true })).toBe(markdown);
    }
  });

  it('takes a formula typed as text as it is, and escapes the text around it', () => {
    expect(htmlToMarkdown('<p>*a* $\\frac{a_1}{b} * c$ _d_ $5</p>', { math: true })).toBe('\\*a\\* $\\frac{a_1}{b} * c$ \\_d\\_ $5');
    expect(htmlToMarkdown('<p>$a * b$</p>')).toBe('$a \\* b$');
  });

  it('leaves a document alone when math is off', () => {
    expect(markdownToEditorHtml('a $x$')).toBe('<p>a $x$</p>\n');
    expect(throughEditor('a $x$ and $*b*$')).toBe('a $x$ and $*b*$');
  });

  it('does not take markdown from an attribute that is not a formula', () => {
    const forged = encodeURIComponent('$x$\n\n<img src=x onerror=alert(1)>');
    expect(htmlToMarkdown(`<p><span data-md-tex="${forged}">hi</span></p>`, { math: true })).toBe('hi');
  });
});
