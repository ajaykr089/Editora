import { describe, expect, it } from 'vitest';
import { cleanPaste, markdownToHtml, textToHtml } from '../index';

describe('markdownToHtml', () => {
  it('still takes the autolink flag as its second argument', () => {
    expect(markdownToHtml('see https://example.com', false)).toBe('<p>see https://example.com</p>');
    expect(markdownToHtml('see https://example.com')).toBe('<p>see <a href="https://example.com">https://example.com</a></p>');
  });

  it('writes task items as glyphs by default', () => {
    expect(markdownToHtml('- [ ] todo\n- [x] done')).toBe('<ul><li>☐ todo</li><li>☑ done</li></ul>');
  });

  it("writes Editora's checklist markup when asked", () => {
    expect(markdownToHtml('- [ ] todo\n- [x] **done**', { taskList: 'checklist' })).toBe(
      '<ul data-type="checklist">' +
        '<li data-type="checklist-item" data-checked="false"><p>todo</p></li>' +
        '<li data-type="checklist-item" data-checked="true"><p><strong>done</strong></p></li>' +
        '</ul>',
    );
  });

  it('keeps ordinary lists ordinary in checklist mode, and nests a checklist under a bullet', () => {
    expect(markdownToHtml('- a\n- b', { taskList: 'checklist' })).toBe('<ul><li>a</li><li>b</li></ul>');
    expect(markdownToHtml('- plan\n  - [ ] step', { taskList: 'checklist' })).toBe(
      '<ul><li>plan<ul data-type="checklist"><li data-type="checklist-item" data-checked="false"><p>step</p></li></ul></li></ul>',
    );
  });

  it('turns images into <img>, but only from http(s) and data:image sources', () => {
    expect(markdownToHtml('![A cat](https://example.com/cat.png "Cat")')).toBe(
      '<p><img src="https://example.com/cat.png" alt="A cat"></p>',
    );
    expect(markdownToHtml('![x](javascript:alert(1))')).not.toContain('<img');
    expect(markdownToHtml('![x](data:image/png;base64,iVBORw0KGgo=)')).toContain('<img src="data:image/png;base64,iVBORw0KGgo="');
  });

  it('escapes what an image says about itself', () => {
    expect(markdownToHtml('![a"><b>](https://example.com/x.png)')).toBe(
      '<p><img src="https://example.com/x.png" alt="a&quot;&gt;&lt;b&gt;"></p>',
    );
  });

  it('keeps a link next to an image', () => {
    expect(markdownToHtml('![logo](https://example.com/l.png) [home](https://example.com)')).toBe(
      '<p><img src="https://example.com/l.png" alt="logo"> <a href="https://example.com">home</a></p>',
    );
  });
});

describe('the taskList option further up', () => {
  it('passes through textToHtml and cleanPaste', () => {
    const markdown = '# Plan\n\n- [ ] write\n- [x] test';
    expect(textToHtml(markdown, { taskList: 'checklist' }).html).toContain('data-type="checklist"');
    expect(cleanPaste({ text: markdown }, { taskList: 'checklist' }).html).toContain('data-type="checklist-item"');
    expect(cleanPaste({ text: markdown }).html).toContain('☐ write');
  });
});
