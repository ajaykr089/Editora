import { cleanPaste } from '../clean.js';
import { extractRtfPictures, pictureDataUrl } from '../rtf.js';

const WORD_HEAD = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta name=ProgId content=Word.Document></head><body>';
const word = (body: string) => `${WORD_HEAD}${body}</body></html>`;

/** A Word list paragraph: `margin` in points sets the level's indent, as Word writes it. */
const item = (list: string, level: number, marker: string, text: string, margin = 18 * level) =>
  `<p class=MsoListParagraph style='margin-left:${margin}pt;text-indent:-18pt;mso-list:${list} level${level} lfo1'><![if !supportLists]><span style='mso-list:Ignore'>${marker}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span><![endif]>${text}</p>`;

describe('Word lists', () => {
  it('keeps a paragraph inside the item it continues (same indent, no marker)', () => {
    const html = word(
      item('l0', 1, '1.', 'First') +
        `<p class=MsoListParagraph style='margin-left:18pt'>More about the first.</p>` +
        item('l0', 1, '2.', 'Second'),
    );
    expect(cleanPaste(html).html).toBe('<ol><li>First<br>More about the first.</li><li>Second</li></ol>');
  });

  it('keeps the depth of a skipped level, with no marker for the level between and numbers unchanged', () => {
    const html = word(item('l0', 1, '1.', 'Top') + item('l0', 3, 'i.', 'Deep') + item('l0', 2, 'a.', 'Middle'));
    expect(cleanPaste(html).html).toBe(
      '<ol><li>Top<ol><li style="list-style-type: none"><ol><li>Deep</li></ol></li><li value="1">Middle</li></ol></li></ol>',
    );
  });

  it('starts a numbered list at the number Word shows', () => {
    const html = word(item('l0', 1, '3.', 'Third') + item('l0', 1, '4.', 'Fourth'));
    expect(cleanPaste(html).html).toBe('<ol start="3"><li>Third</li><li>Fourth</li></ol>');
  });

  it('nests items across the empty bookmark ends Word leaves between paragraphs', () => {
    const html = word(
      item('l1', 1, '1.', 'Four') +
        `<span style='mso-bookmark:_Hlk1'></span> <span style='mso-bookmark:_Hlk2'></span>` +
        item('l0', 2, 'a.', 'Sub', 49.65),
    );
    expect(cleanPaste(html).html).toBe('<ol><li>Four<ol><li>Sub</li></ol></li></ol>');
  });

  it('nests items Word wrote as a real list between list paragraphs', () => {
    const html = word(
      item('l0', 1, '·', 'Three') +
        `<ul><li class=MsoListParagraph style='margin-left:36pt;mso-list:l0 level2 lfo1'>Three sub</li></ul>` +
        item('l0', 1, '·', 'Four'),
    );
    expect(cleanPaste(html).html).toBe('<ul><li>Three<ul><li>Three sub</li></ul></li><li>Four</li></ul>');
  });
});

describe('Google Docs lists', () => {
  it('shows a skipped level without a marker and keeps the numbers after it', () => {
    const html = '<b id="docs-internal-guid-1"><ol><ol><li><p>Deep</p></li></ol><li><p>Next</p></li></ol></b>';
    expect(cleanPaste(html).html).toBe('<ol><li style="list-style-type: none"><ol><li>Deep</li></ol></li><li value="1">Next</li></ol>');
  });
});

describe('Word formatting', () => {
  it('keeps bold that Word marks normal only for right-to-left text', () => {
    const html = word(`<p class=MsoNormal><b style='mso-bidi-font-weight:normal'>Total</b> due</p>`);
    expect(cleanPaste(html).html).toBe('<p><strong>Total</strong> due</p>');
  });

  it('still drops the Google Docs wrapper and spans marked font-weight normal', () => {
    expect(cleanPaste('<b id="docs-internal-guid-1"><p>Plain</p></b>').html).toBe('<p>Plain</p>');
    expect(cleanPaste('<p><b style="font-weight:400">Plain</b></p>').html).toBe('<p>Plain</p>');
  });

  it('does not make a heading of a short line in Word\'s default size when the rest is set smaller', () => {
    const html = word(
      `<style>p.MsoNormal{font-size:12pt}</style><p class=MsoNormal><b>T ID 1</b></p>` +
        `<p class=MsoNormal><span style='font-size:10pt'>A long paragraph of body text that is set smaller by hand in this document.</span></p>`,
    );
    expect(cleanPaste(html).html).toBe(
      '<p><strong>T ID 1</strong></p><p>A long paragraph of body text that is set smaller by hand in this document.</p>',
    );
  });
});

// A 1x1 PNG, and the RTF groups Word writes for a picture: the PNG and a WMF stand-in for old readers.
const PNG_HEX = '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63f8cfc0f01f00050001ff89993d1d0000000049454e44ae426082';
const PNG_URL = pictureDataUrl({ type: 'image/png', hex: PNG_HEX })!;
const picture = (hex = PNG_HEX, blip = 'pngblip') =>
  `{\\*\\shppict{\\pict{\\*\\picprop\\shplid1025{\\sp{\\sn shapeType}{\\sv 75}}}\\picw26\\pich26\\${blip}\\bliptag-255{\\*\\blipuid f0c1e4483ef5db7a7fc6294ea36898f5}${hex}}}` +
  `{\\nonshppict{\\pict\\picw26\\pich26\\wmetafile8 0100090000035000000000002700000000000400}}`;
const rtf = (...pictures: string[]) => `{\\rtf1\\ansi{\\fonttbl{\\f0 Calibri;}}\\pard ${pictures.join('\\par ')}\\par}`;
const localImage = (n: number, shapes = `Picture_x0020_${n}`) =>
  `<img width=26 height=26 src="file:///C:/Users/me/AppData/Local/Temp/msohtmlclip1/01/clip_image00${n}.png" v:shapes="${shapes}">`;

describe('Word pictures from the RTF copy', () => {
  it('reads PNG and JPEG pictures and skips the WMF stand-ins', () => {
    const pictures = extractRtfPictures(rtf(picture(), picture('ffd8ffe000104a464946', 'jpegblip')));
    expect(pictures.map((entry) => entry.type)).toEqual(['image/png', 'image/jpeg']);
    expect(pictures[0].hex).toBe(PNG_HEX);
    expect(PNG_URL).toMatch(/^data:image\/png;base64,iVBORw0KGgo/);
  });

  it('gives local-file images their data, in order', () => {
    const html = word(`<p class=MsoNormal>${localImage(1)} and ${localImage(2)}</p>`);
    const result = cleanPaste({ html, rtf: rtf(picture(), picture()) });
    expect(result.images.map((image) => image.status)).toEqual(['kept', 'kept']);
    expect(result.html).toBe(`<p><img src="${PNG_URL}" width="26" height="26"> and <img src="${PNG_URL}" width="26" height="26"></p>`);
    expect(result.warnings).toEqual([]);
  });

  it('matches pictures the HTML already carries as data, so the order still lines up', () => {
    const html = word(`<p class=MsoNormal><img src="data:image/png;base64,AAAA" v:shapes="Picture_x0020_1"> ${localImage(2)}</p>`);
    const result = cleanPaste({ html, rtf: rtf(picture('ffd8ffe000104a464946', 'jpegblip'), picture()) });
    expect(result.html).toContain('src="data:image/png;base64,AAAA"');
    expect(result.html).toContain(`src="${PNG_URL}"`);
  });

  it('adds a picture Word wrote only as VML (Chrome drops the conditional comments)', () => {
    const html = word(
      `<p class=MsoNormal><v:shape id="Picture_x0020_1" style='width:15pt;height:15pt'><v:imagedata src="file:///C:/x/clip_image001.png"></v:imagedata></v:shape></p>`,
    );
    const result = cleanPaste({ html, rtf: rtf(picture()) });
    expect(result.html).toBe(`<p><img src="${PNG_URL}" width="20" height="20"></p>`);
  });

  it('drops the image Word draws for shapes that are not pictures, which the RTF has no data for', () => {
    const html = word(
      `<p class=MsoNormal><!--[if gte vml 1]><v:shape id="Picture_x0020_2"><v:imagedata src="file:///C:/x/clip_image002.png"/></v:shape><![endif]-->${localImage(1, 'Group_x0020_8 Rectangle_x0020_4')}${localImage(2)}</p>`,
    );
    const result = cleanPaste({ html, rtf: rtf(picture()) });
    expect(result.html).toBe(`<p><img src="${PNG_URL}" width="26" height="26"></p>`);
  });

  it('matches nothing when the counts differ, and says so', () => {
    const html = word(`<p class=MsoNormal>${localImage(1)}${localImage(2)}</p>`);
    const result = cleanPaste({ html, rtf: rtf(picture()) });
    expect(result.html).not.toContain('<img');
    expect(result.warnings.join(' ')).toMatch(/not matched: 2 in the HTML, 1 in the RTF/);
  });
});
