import { describe, expect, it } from 'vitest';
import { formatLightweightCode } from '../extensions/LightweightFormatter';

/** The text a reader sees from inline-only HTML: whitespace runs collapse to one space, the ends are trimmed. */
function shownText(html: string): string {
  const host = document.createElement('div');
  host.innerHTML = html;
  return (host.textContent || '').replace(/\s+/g, ' ').trim();
}

describe('LightweightFormatter: HTML inline content', () => {
  it('keeps inline elements on the line of their text, without adding spaces', () => {
    expect(formatLightweightCode('<p>Hello <b>there</b>!</p>')).toBe('<p>Hello <b>there</b>!</p>');
    expect(formatLightweightCode('<div>Price:<strong>$5</strong><em>now</em></div>')).toBe(
      '<div>\n  Price:<strong>$5</strong><em>now</em>\n</div>'
    );
    expect(formatLightweightCode('<p>Call <code>x()</code>.</p>')).toBe('<p>Call <code>x()</code>.</p>');
  });

  it('keeps the space between two inline elements, and adds none between images', () => {
    expect(formatLightweightCode('<p><b>a</b> <i>b</i></p>')).toBe('<p><b>a</b> <i>b</i></p>');
    expect(formatLightweightCode('<div><img src="a.png" alt=""><img src="b.png" alt=""></div>')).toBe(
      '<div>\n  <img src="a.png" alt=""><img src="b.png" alt="">\n</div>'
    );
  });

  it('keeps the author’s line breaks in text and re-indents them', () => {
    expect(formatLightweightCode('<main><p>First line\n      second line with <code>x()</code>.</p></main>')).toBe(
      '<main>\n  <p>\n    First line\n    second line with <code>x()</code>.\n  </p>\n</main>'
    );
  });

  it('leaves a tag whose attributes span lines as written', () => {
    const input = '<p>see <a\n  href="/x"\n  title="t">link</a> now</p>';
    expect(formatLightweightCode(input)).toBe(input);
  });

  it('keeps a comment between two words in the run', () => {
    expect(formatLightweightCode('<p>a<!-- c -->b</p>')).toBe('<p>a<!-- c -->b</p>');
  });

  it('still puts block elements on lines of their own', () => {
    expect(formatLightweightCode('<ul><li><a href="/x">Home</a></li><li>Go <a href="/y">here</a>, ok</li></ul>')).toBe(
      '<ul>\n  <li><a href="/x">Home</a></li>\n  <li>Go <a href="/y">here</a>, ok</li>\n</ul>'
    );
    expect(formatLightweightCode('<select><option>a</option><option>b</option></select>')).toBe(
      '<select>\n  <option>a</option>\n  <option>b</option>\n</select>'
    );
  });

  it('adds no space around a select or a textarea, and keeps the textarea text as it is', () => {
    expect(formatLightweightCode('<form><label>Name <input name="n"></label><select><option>a</option><option>b</option></select></form>')).toBe(
      '<form>\n  <label>Name <input name="n"></label><select>\n    <option>a</option>\n    <option>b</option>\n  </select>\n</form>'
    );
    expect(formatLightweightCode('<p>Pick <select name="s"><option>a</option></select> then <b>go</b></p>')).toBe(
      '<p>\n  Pick <select name="s">\n    <option>a</option>\n  </select> then <b>go</b>\n</p>'
    );
    expect(formatLightweightCode('<div><label>Bio</label><textarea>  keep\n    this</textarea><button>Save</button></div>')).toBe(
      '<div>\n  <label>Bio</label><textarea>  keep\n    this</textarea><button>Save</button>\n</div>'
    );
  });

  it('never changes the text a reader sees in inline content', () => {
    const samples = [
      'Hello <b>there</b>!',
      'a<i>b</i>c <u>d</u> e',
      '<a href="#">x</a>, <a href="#">y</a>.',
      'one\n<b>two</b>\nthree<span>four</span>',
      '<small>(<em>note</em>)</small>',
    ];
    for (const sample of samples) {
      const html = `<p>${sample}</p>`;
      expect(shownText(formatLightweightCode(html))).toBe(shownText(html));
    }
  });

  it('leaves XML text handling as it was', () => {
    expect(formatLightweightCode('<?xml version="1.0"?><root><item>a</item></root>')).toBe(
      '<?xml version="1.0"?>\n<root>\n  <item>a</item>\n</root>'
    );
  });
});
