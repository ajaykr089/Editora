import { describe, expect, it } from 'vitest';
import { getCleanEditorHTML, stripEditorUiArtifacts } from '../editorOutput';

const withHandles =
  '<div class="rte-table-wrapper"><table><tbody><tr>' +
  '<td style="position: relative;">a<div class="resize-handle" style="position: absolute; right: -4px;"></div></td>' +
  '<td>b</td></tr></tbody></table><div class="table-resize-handle"></div></div>';

describe('stripEditorUiArtifacts', () => {
  it('returns html without resize handles untouched', () => {
    const html = '<p>hello <strong>world</strong></p><table><tbody><tr><td>x</td></tr></tbody></table>';
    expect(stripEditorUiArtifacts(html)).toBe(html);
  });

  it('removes column and table resize handles', () => {
    const out = stripEditorUiArtifacts(withHandles);
    expect(out).not.toContain('resize-handle');
    expect(out).toContain('<td>a</td>');
    expect(out).toContain('<td>b</td>');
    expect(out).toContain('rte-table-wrapper');
  });

  it('drops the anchor style the plugin added, and an emptied style attribute', () => {
    const out = stripEditorUiArtifacts(withHandles);
    expect(out).not.toContain('position');
    expect(out).not.toContain('style=');
  });

  it('keeps other inline styles on the cell', () => {
    const html = '<table><tbody><tr><td style="position: relative; color: red;">a<div class="resize-handle"></div></td></tr></tbody></table>';
    const out = stripEditorUiArtifacts(html);
    expect(out).toContain('color: red');
    expect(out).not.toContain('position');
  });

  it('leaves position: relative alone on a cell that never held a handle', () => {
    const html = '<table><tbody><tr><td style="position: relative;">a</td><td>b<div class="resize-handle"></div></td></tr></tbody></table>';
    expect(stripEditorUiArtifacts(html)).toContain('<td style="position: relative;">a</td>');
  });

  it('is a no-op for empty input and does not execute markup while parsing', () => {
    expect(stripEditorUiArtifacts('')).toBe('');
    (window as any).__stripPwned = 0;
    stripEditorUiArtifacts('<img src="x" onerror="window.__stripPwned=1"><div class="resize-handle"></div>');
    expect((window as any).__stripPwned).toBe(0);
  });
});

describe('getCleanEditorHTML', () => {
  it('reads an element without the handles and tolerates null', () => {
    const el = document.createElement('div');
    el.innerHTML = withHandles;
    expect(getCleanEditorHTML(el)).not.toContain('resize-handle');
    expect(getCleanEditorHTML(null)).toBe('');
  });
});

describe('stripEditorUiArtifacts and the media manager', () => {
  it('drops an upload that has not finished', () => {
    const html = '<p>a</p><figure class="rte-media" data-rte-media-pending="upload-1"></figure><p>b</p>';
    expect(stripEditorUiArtifacts(html)).toBe('<p>a</p><p>b</p>');
  });

  it('removes the editing-only contenteditable from captioned media, keeping everything else', () => {
    const html =
      '<figure class="rte-media" contenteditable="false" data-align="center" style="display: table;"><img src="a.png" alt="A"><figcaption contenteditable="true">Caption</figcaption></figure>';
    expect(stripEditorUiArtifacts(html)).toBe(
      '<figure class="rte-media" data-align="center" style="display: table;"><img src="a.png" alt="A"><figcaption>Caption</figcaption></figure>',
    );
  });

  it('drops a caption that nobody wrote in', () => {
    const html = '<figure class="rte-media" contenteditable="false"><img src="a.png"><figcaption contenteditable="true"><br></figcaption></figure>';
    expect(stripEditorUiArtifacts(html)).toBe('<figure class="rte-media"><img src="a.png"></figure>');
  });

  it('leaves other figures alone', () => {
    const html = '<figure contenteditable="false"><img src="a.png"><figcaption></figcaption></figure>';
    expect(stripEditorUiArtifacts(html)).toBe(html);
  });
});

describe('stripEditorUiArtifacts and the translation workflow', () => {
  it('drops the segment numbers the plugin puts on every paragraph', () => {
    const html = '<p data-translation-segment-id="translation-segment-1">a</p><h2 data-translation-segment-id="translation-segment-2">b</h2>';
    expect(stripEditorUiArtifacts(html)).toBe('<p>a</p><h2>b</h2>');
  });

  it('keeps a lock the author set', () => {
    const html =
      '<p data-translation-segment-id="translation-segment-1" data-translation-locked="true" contenteditable="false">a</p>';
    expect(stripEditorUiArtifacts(html)).toBe('<p data-translation-locked="true" contenteditable="false">a</p>');
  });
});

describe('what only exists while editing', () => {
  const clean = stripEditorUiArtifacts;

  it('saves a data token and not the value a preview shows', () => {
    expect(clean('<p><span class="rte-data-binding rte-data-binding-preview" data-binding-key="user.name" role="button" tabindex="0">Ana</span></p>'))
      .toBe('<p><span class="rte-data-binding" data-binding-key="user.name">{{user.name}}</span></p>');
  });

  it('saves both branches of a conditional block that is being previewed', () => {
    const out = clean('<section class="rte-conditional-block rte-conditional-preview" data-has-else="true"><div data-slot="if" class="rte-conditional-hidden" contenteditable="false">a</div><div data-slot="else" contenteditable="false">b</div></section>');
    expect(out).not.toMatch(/rte-conditional-(preview|hidden)|contenteditable/);
  });

  it('leaves out how a formula, an embed or a merge tag looks while it is selected', () => {
    expect(clean('<p class="rte-selected-embed-object"><iframe data-rte-selected-object="true"></iframe></p>')).toBe('<p><iframe></iframe></p>');
    expect(clean('<span class="math-formula math-object-selected" data-rte-selected-object="true">x</span>')).toBe('<span class="math-formula">x</span>');
    expect(clean('<span class="rte-merge-tag rte-merge-tag-selected">x</span>')).toBe('<span class="rte-merge-tag">x</span>');
  });

  it('does not let the reader of a published page type in the footnotes', () => {
    const out = clean('<p>a<sup class="rte-footnote-ref rte-footnote-selected" contenteditable="false">1</sup></p><section class="rte-footnotes" contenteditable="false"><ol><li contenteditable="false"><div class="rte-footnote-content" contenteditable="true">n</div></li></ol></section>');
    expect(out).toBe('<p>a<sup class="rte-footnote-ref">1</sup></p><section class="rte-footnotes"><ol><li><div class="rte-footnote-content">n</div></li></ol></section>');
  });
});
