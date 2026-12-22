import { describe, expect, it } from 'vitest';
import { prepareForExport } from '../prepare';

const word = (html: string) => prepareForExport(html, 'word');

describe('what goes into a file', () => {
  it('leaves ordinary content alone, and names the file after the first heading', () => {
    const html = '<h2>Plan  for\n May</h2><p>One <strong>two</strong></p>';
    expect(word(html)).toEqual({ html, title: 'Plan for May', warnings: [] });
    expect(word('<h1></h1><h2>Second</h2>').title).toBe('Second');
    expect(word('<p>None</p>').title).toBe('');
  });

  it('writes suggestions as if accepted', () => {
    const result = word(
      '<p>a <span class="rte-track-insert" data-track-change="insert">new</span><span class="rte-track-delete" data-track-change="delete">old</span></p>' +
        '<p><span data-track-change="delete">gone</span></p><p data-track-change="block-delete">also gone</p><p></p>',
    );
    expect(result.html).toBe('<p>a <span class="rte-track-insert" data-track-change="insert">new</span></p><p></p>');
    expect(result.warnings).toEqual(['4 suggested changes were written as if accepted']);
  });

  it('writes a formula once, as text', () => {
    const { html, warnings } = word(
      '<p>x <span class="math-formula" data-math-formula="E = mc^2" data-math-format="latex"><span class="katex-mathml">E=mc2</span><span class="katex-html">E=mc2</span></span></p>' +
        '<p><span data-math-formula="&lt;math&gt;&lt;mi&gt;a&lt;/mi&gt;&lt;mo&gt;+&lt;/mo&gt;&lt;mi&gt;b&lt;/mi&gt;&lt;/math&gt;" data-math-format="mathml">drawn</span></p>',
    );
    const page = new DOMParser().parseFromString(html, 'text/html');
    expect(Array.from(page.querySelectorAll('p'), (p) => p.textContent)).toEqual(['x E = mc^2', 'a+b']);
    expect(warnings).toEqual(['2 formulas were written as text']);
  });

  it('writes players and embedded pages as links, and says when one is left out', () => {
    const { html, warnings } = word('<p>a</p><iframe src="https://v.test/1" title="Demo"></iframe><video><source src="https://v.test/2.mp4"></video><p>b <audio src="blob:x"></audio></p>');
    expect(html).toBe('<p>a</p><p><a href="https://v.test/1">Demo</a></p><p><a href="https://v.test/2.mp4">https://v.test/2.mp4</a></p><p>b </p>');
    expect(warnings).toEqual(['2 videos, recordings or embedded pages were written as a link', '1 video or recording was left out']);
  });

  it('never writes a script address as a link', () => {
    expect(word('<iframe src="javascript:alert(1)"></iframe>').html).toBe('');
  });

  it('opens collapsed sections and keeps table captions', () => {
    expect(word('<details><summary>More</summary><p>in</p></details>').html).toBe('<div><p><strong>More</strong></p><p>in</p></div>');
    expect(word('<table><caption>Sales</caption><tbody><tr><td>1</td></tr></tbody></table>').html).toBe('<p>Sales</p><table><tbody><tr><td>1</td></tr></tbody></table>');
  });

  it('keeps links to footnotes and anchors working', () => {
    const { html } = word('<p>x<a href="#n1">1</a> <a href="#mid">m</a></p><ol><li id="n1">Note <a href="#r">back</a></li></ol><p>y <span id="mid"></span></p>');
    expect(html).toContain('<li><p id="n1">Note ');
    expect(html).toContain('<p id="mid">y ');
    const taken = word('<p><a href="#in">x</a></p><h2 id="top">T <span id="in"></span></h2>').html;
    expect(taken).toContain('href="#top"');
    expect(() => word('<a href="#100%">x</a><a href="#">y</a>')).not.toThrow();
  });

  it('says which looks a file does not have', () => {
    expect(word('<p style="margin-left:40px;line-height:2">x</p><p dir="rtl">y</p>').warnings).toHaveLength(3);
    expect(prepareForExport('<p><span data-comment-id="1">x</span></p>', 'pdf').warnings).toEqual(['Comments are not in the PDF']);
  });

  it('leaves editing handles out and runs nothing', () => {
    const { html } = word('<table><tbody><tr><td>a<div class="resize-handle"></div></td></tr></tbody></table><img src="x" onerror="window.hacked = true">');
    expect(html).not.toContain('resize-handle');
    expect((window as any).hacked).toBeUndefined();
  });
});
