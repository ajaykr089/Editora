import { describe, expect, it } from 'vitest';
import { sanitizeHTML, sanitizeInputHTML, sanitizePastedHTML } from '../sanitizeHTML';

describe('sanitizeHTML', () => {
  it('strips <script> tags entirely', () => {
    const result = sanitizeHTML('<p>hi</p><script>alert(1)</script>');
    expect(result).not.toContain('<script');
    expect(result).not.toContain('alert(1)');
    expect(result).toContain('<p>hi</p>');
  });

  it('strips on* event handler attributes', () => {
    const result = sanitizeHTML('<img src="x.png" onerror="alert(1)">');
    expect(result).not.toContain('onerror');
    expect(result).not.toContain('alert(1)');
  });

  it('blocks javascript: URLs in href', () => {
    const result = sanitizeHTML('<a href="javascript:alert(1)">click</a>');
    expect(result).not.toContain('javascript:');
  });

  it('blocks javascript: URLs that use embedded whitespace to bypass naive startsWith checks', () => {
    // Browsers strip embedded tab/newline characters from a URL scheme before
    // evaluating it, so `jav\tascript:` is equivalent to `javascript:`. A
    // naive `href.startsWith('javascript:')` check misses this; DOMPurify's
    // ALLOWED_URI_REGEXP does not.
    const result = sanitizeHTML('<a href="jav&#9;ascript:alert(1)">click</a>');
    expect(result.toLowerCase()).not.toContain('javascript:');
  });

  it('removes <iframe> by default', () => {
    const result = sanitizeHTML('<iframe src="https://example.com"></iframe><p>kept</p>');
    expect(result).not.toContain('<iframe');
    expect(result).toContain('<p>kept</p>');
  });

  it('allows <iframe> when explicitly opted into via a custom allowedTags list', () => {
    const result = sanitizeHTML('<iframe src="https://example.com"></iframe>', {
      allowedTags: ['iframe'],
    });
    expect(result).toContain('<iframe');
  });

  it('allows safe http(s) URLs and common data: image URLs', () => {
    const httpResult = sanitizeHTML('<a href="https://example.com">link</a>');
    expect(httpResult).toContain('href="https://example.com"');

    const dataImgResult = sanitizeHTML('<img src="data:image/png;base64,iVBORw0KGgo=">');
    expect(dataImgResult).toContain('data:image/png;base64,iVBORw0KGgo=');
  });

  it('preserves allowed structural and formatting tags', () => {
    const html = '<h1>Title</h1><p>Some <strong>bold</strong> and <em>italic</em> text.</p><ul><li>one</li></ul>';
    const result = sanitizeHTML(html);
    expect(result).toBe(html);
  });

  it('keeps a captioned image: <figure>, <img> and <figcaption>, with the classes that style them', () => {
    const html = '<figure class="rte-media" data-align="center"><img src="https://example.com/a.png" alt="A"><figcaption>Caption</figcaption></figure>';
    expect(sanitizeHTML(html)).toBe(html);
    expect(sanitizeInputHTML(html)).toBe(html);
  });

  it('keeps the start number and direction of an ordered list', () => {
    const html = '<ol start="5"><li>five</li><li>six</li></ol><ol reversed=""><li>b</li><li>a</li></ol>';
    expect(sanitizeHTML(html)).toBe(html);
  });

  it("keeps a list item's own number and an item that only holds a deeper list", () => {
    const html = '<ol><li style="list-style-type: none"><ol><li>deep</li></ol></li><li value="1">next</li></ol>';
    expect(sanitizeHTML(html)).toBe(html);
    expect(sanitizeInputHTML(html)).toBe(html);
  });

  it('passes html through unmodified when sanitize is explicitly disabled', () => {
    const html = '<script>alert(1)</script>';
    const result = sanitizeHTML(html, { sanitize: false });
    expect(result).toBe(html);
  });

  it('honors a custom allowedTags allowlist, dropping tags outside it', () => {
    const result = sanitizeHTML('<p>keep</p><h1>drop</h1>', { allowedTags: ['p'] });
    expect(result).toContain('<p>keep</p>');
    expect(result).not.toContain('<h1>');
  });
});

describe('sanitizePastedHTML', () => {
  it('sanitizes by default', () => {
    const result = sanitizePastedHTML('<script>alert(1)</script><p>ok</p>');
    expect(result).not.toContain('<script');
  });

  it('skips sanitization when sanitizeOnPaste is false', () => {
    const html = '<script>alert(1)</script>';
    const result = sanitizePastedHTML(html, undefined, { sanitizeOnPaste: false });
    expect(result).toBe(html);
  });
});

describe('sanitizeInputHTML', () => {
  it('sanitizes by default', () => {
    const result = sanitizeInputHTML('<img src=x onerror=alert(1)>');
    expect(result).not.toContain('onerror');
  });

  it('skips sanitization when sanitizeOnInput is false', () => {
    const html = '<img src=x onerror=alert(1)>';
    const result = sanitizeInputHTML(html, undefined, { sanitizeOnInput: false });
    expect(result).toBe(html);
  });
});

describe('trusted embed iframes (input path only)', () => {
  const marked = '<iframe data-editora-embed="true" src="https://example.com/embed" width="100%" height="400"></iframe>';

  it('keeps an iframe the embed plugin marked, so a later edit does not delete it', () => {
    const result = sanitizeInputHTML(`<p>text</p>${marked}`);
    expect(result).toContain('<iframe');
    expect(result).toContain('src="https://example.com/embed"');
  });

  it('still removes an unmarked iframe on the input path', () => {
    const result = sanitizeInputHTML('<p>text</p><iframe src="https://example.com/embed"></iframe>');
    expect(result).not.toContain('<iframe');
  });

  it('never keeps a marked iframe on the paste path', () => {
    expect(sanitizePastedHTML(marked)).not.toContain('<iframe');
    expect(sanitizeHTML(marked)).not.toContain('<iframe');
  });

  it('does not let the exemption leak into a later paste sanitize', () => {
    sanitizeInputHTML(marked);
    expect(sanitizePastedHTML(marked)).not.toContain('<iframe');
  });

  it('removes a marked iframe whose src is not a plain http(s) URL', () => {
    for (const src of ['javascript:alert(1)', 'data:text/html,<b>x</b>', 'ftp://example.com', 'https://', 'http://a b']) {
      const result = sanitizeInputHTML(`<iframe data-editora-embed="true" src="${src}"></iframe>`);
      expect(result).not.toContain('<iframe');
    }
  });

  it('strips srcdoc and event handlers from a kept iframe', () => {
    const result = sanitizeInputHTML(
      '<iframe data-editora-embed="true" src="https://example.com/embed" srcdoc="<script>alert(1)</script>" onload="alert(2)"></iframe>',
    );
    expect(result).toContain('<iframe');
    expect(result).not.toContain('srcdoc');
    expect(result).not.toContain('onload');
  });
});

describe('trusted embed iframes mixed with other iframes in one document', () => {
  const marked = '<iframe data-editora-embed="true" src="https://example.com/embed"></iframe>';
  const unmarked = '<iframe src="https://evil.example/frame"></iframe>';
  const unsafeMarked = '<iframe data-editora-embed="true" src="javascript:alert(1)"></iframe>';
  const count = (html: string) => (html.match(/<iframe/g) || []).length;

  it('does not let one trusted embed unlock the unmarked iframes after it', () => {
    const result = sanitizeInputHTML(`${marked}${unmarked}`);
    expect(count(result)).toBe(1);
    expect(result).toContain('example.com/embed');
    expect(result).not.toContain('evil.example');
  });

  it('drops an unmarked iframe regardless of the order', () => {
    const result = sanitizeInputHTML(`${unmarked}${marked}${unmarked}`);
    expect(count(result)).toBe(1);
    expect(result).not.toContain('evil.example');
  });

  it('drops a marked iframe with an unsafe src instead of leaving a src-less frame', () => {
    const result = sanitizeInputHTML(`${marked}${unsafeMarked}`);
    expect(count(result)).toBe(1);
    expect(result).not.toContain('javascript');
  });

  it('keeps several genuinely trusted embeds', () => {
    const second = '<iframe data-editora-embed="true" src="https://example.org/two"></iframe>';
    expect(count(sanitizeInputHTML(`${marked}<p>x</p>${second}`))).toBe(2);
  });

  it('still honours an allowlist that explicitly includes iframe', () => {
    const result = sanitizeInputHTML(`${marked}${unmarked}`, { allowedTags: ['p', 'iframe'] });
    expect(count(result)).toBe(2);
  });
});

describe('media manager output', () => {
  const embed =
    '<figure class="rte-media rte-embed" data-align="center" data-provider="youtube" contenteditable="false" style="display: block; width: 100%; max-width: 720px; margin: 1em auto;">' +
    '<iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ" title="YouTube video" allow="autoplay; fullscreen" allowfullscreen="" loading="lazy" frameborder="0" data-editora-embed="true" style="display: block; width: 100%; aspect-ratio: 1.7778; border: 0;"></iframe>' +
    '<figcaption contenteditable="true">Caption</figcaption></figure>';

  it('keeps an embedded player, with its title and its shape, through the input path', () => {
    const result = sanitizeInputHTML(`<p>a</p>${embed}`);
    expect(result).toContain('<iframe');
    expect(result).toContain('src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"');
    expect(result).toContain('title="YouTube video"');
    expect(result).toContain('aspect-ratio');
    expect(result).toContain('class="rte-media rte-embed"');
    expect(result).toContain('data-provider="youtube"');
  });

  it('keeps a player that has been saved and loaded again (it carries its own trust mark)', () => {
    const once = sanitizeInputHTML(embed);
    expect(sanitizeInputHTML(once)).toContain('<iframe');
  });

  it('does not keep an iframe of the same shape without the mark, or one pasted in', () => {
    const unmarked = embed.replace(' data-editora-embed="true"', '');
    expect(sanitizeInputHTML(unmarked)).not.toContain('<iframe');
    expect(sanitizePastedHTML(embed)).not.toContain('<iframe');
  });

  it('keeps audio with controls, and a gallery grid', () => {
    const audio = '<figure class="rte-media"><audio src="https://cdn.test/a.mp3" controls="" style="display: block; width: 320px;"></audio></figure>';
    expect(sanitizeInputHTML(audio)).toContain('<audio');
    expect(sanitizeInputHTML(audio)).toContain('controls');
    const gallery =
      '<figure class="rte-media rte-gallery" data-columns="3" style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px;"><img src="https://cdn.test/1.jpg" alt="One" style="aspect-ratio: 4 / 3; object-fit: cover;"><figcaption style="grid-column: 1 / -1;">Cap</figcaption></figure>';
    const result = sanitizeInputHTML(gallery);
    expect(result).toContain('class="rte-media rte-gallery"');
    expect(result).toContain('grid-template-columns');
    expect(result).toContain('<figcaption');
  });
});

describe('formulas', () => {
  it('keeps them only on the editor input path: sanitizeHTML() and paste still remove SVG and MathML', () => {
    const html = '<p>a<svg><path d="M0 0"></path></svg><math><mi>x</mi></math></p>';
    expect(sanitizeHTML(html)).not.toMatch(/<svg|<math|<path/);
    expect(sanitizePastedHTML(html)).not.toMatch(/<svg|<math|<path/);
    expect(sanitizeInputHTML(html)).toMatch(/<svg/);
    // A page's own allowlist is used as given.
    expect(sanitizeInputHTML(html, { allowedTags: ['p'] })).not.toMatch(/<svg|<math/);
  });

  it('keeps a MathML formula through the input sanitizer', () => {
    const html =
      '<p><span class="math-formula" data-math-format="mathml"><math xmlns="http://www.w3.org/1998/Math/MathML" display="inline"><mrow><mo>(</mo><mfrac><mi>a</mi><mi>b</mi></mfrac><mo>)</mo></mrow></math></span></p>';
    const out = sanitizeInputHTML(html);
    expect(out).toContain('<mfrac><mi>a</mi><mi>b</mi></mfrac>');
    expect(out).toContain('display="inline"');
  });

  it('keeps everything KaTeX writes for a LaTeX formula', async () => {
    const katex = (await import('katex')).default;
    const rendered = katex.renderToString('\\sqrt{x} + \\overrightarrow{AB}', { throwOnError: false });
    const out = sanitizeInputHTML(`<p><span class="math-formula">${rendered}</span></p>`);
    expect(out).toContain('<annotation encoding="application/x-tex">');
    expect(out).toMatch(/<svg[^>]*viewBox=/);
    expect(out).toMatch(/<path d="M/);
    expect(out.match(/<svg/g)?.length).toBe(rendered.match(/<svg/g)?.length);
  });

  it('still drops scripts and handlers inside math and svg', () => {
    const html =
      '<math><mi onclick="alert(1)">x</mi><mtext><img src=x onerror="alert(1)"></mtext></math>' +
      '<svg><script>alert(1)</script><foreignObject><p>x</p></foreignObject><use href="#a"></use><path d="M0 0" onload="alert(1)"></path></svg>';
    const out = sanitizeInputHTML(html);
    expect(out).not.toMatch(/onclick|onerror|onload|<script|foreignObject|<use/i);
  });
});
