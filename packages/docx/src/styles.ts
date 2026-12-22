import { el } from './xml.js';

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

export const TABLE_BORDERS = el('w:tblBorders', null, ...['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((side) => el(`w:${side}`, { 'w:val': 'single', 'w:sz': 4, 'w:space': 0, 'w:color': 'D0D7DE' })));

export function stylesXml(font: string, size: number, lang: string): string {
  const half = Math.round(size * 2);
  const heading = (level: number, points: number) =>
    el(
      'w:style',
      { 'w:type': 'paragraph', 'w:styleId': `Heading${level}` },
      el('w:name', { 'w:val': `heading ${level}` }),
      el('w:basedOn', { 'w:val': 'Normal' }),
      el('w:next', { 'w:val': 'Normal' }),
      el('w:uiPriority', { 'w:val': 9 }),
      el('w:qFormat'),
      el('w:pPr', null, el('w:keepNext'), el('w:keepLines'), el('w:spacing', { 'w:before': level === 1 ? 360 : 240, 'w:after': 80 }), el('w:outlineLvl', { 'w:val': level - 1 })),
      el('w:rPr', null, el('w:b'), el('w:color', { 'w:val': '1F2328' }), el('w:sz', { 'w:val': points * 2 }), el('w:szCs', { 'w:val': points * 2 })),
    );
  return `${XML}${el(
    'w:styles',
    { 'xmlns:w': W_NS },
    el(
      'w:docDefaults',
      null,
      el('w:rPrDefault', null, el('w:rPr', null, el('w:rFonts', { 'w:ascii': font, 'w:hAnsi': font, 'w:eastAsia': font, 'w:cs': font }), el('w:sz', { 'w:val': half }), el('w:szCs', { 'w:val': half }), el('w:lang', { 'w:val': lang }))),
      el('w:pPrDefault', null, el('w:pPr', null, el('w:spacing', { 'w:after': 160, 'w:line': 276, 'w:lineRule': 'auto' }))),
    ),
    el('w:style', { 'w:type': 'paragraph', 'w:default': 1, 'w:styleId': 'Normal' }, el('w:name', { 'w:val': 'Normal' }), el('w:qFormat'), el('w:rPr', null, el('w:rFonts', { 'w:ascii': font, 'w:hAnsi': font, 'w:eastAsia': font, 'w:cs': font }), el('w:sz', { 'w:val': half }), el('w:szCs', { 'w:val': half }))),
    el('w:style', { 'w:type': 'character', 'w:default': 1, 'w:styleId': 'DefaultParagraphFont' }, el('w:name', { 'w:val': 'Default Paragraph Font' }), el('w:uiPriority', { 'w:val': 1 }), el('w:semiHidden'), el('w:unhideWhenUsed')),
    heading(1, 20),
    heading(2, 16),
    heading(3, 14),
    heading(4, 12),
    heading(5, 11),
    heading(6, 11),
    el(
      'w:style',
      { 'w:type': 'paragraph', 'w:styleId': 'Quote' },
      el('w:name', { 'w:val': 'Quote' }),
      el('w:basedOn', { 'w:val': 'Normal' }),
      el('w:next', { 'w:val': 'Normal' }),
      el('w:uiPriority', { 'w:val': 29 }),
      el('w:qFormat'),
      el('w:pPr', null, el('w:pBdr', null, el('w:left', { 'w:val': 'single', 'w:sz': 18, 'w:space': 8, 'w:color': 'D0D7DE' })), el('w:ind', { 'w:left': 360 })),
      el('w:rPr', null, el('w:color', { 'w:val': '59636E' })),
    ),
    el(
      'w:style',
      { 'w:type': 'paragraph', 'w:styleId': 'Code' },
      el('w:name', { 'w:val': 'Code' }),
      el('w:basedOn', { 'w:val': 'Normal' }),
      el('w:qFormat'),
      el('w:pPr', null, el('w:shd', { 'w:val': 'clear', 'w:color': 'auto', 'w:fill': 'F3F4F6' }), el('w:spacing', { 'w:line': 240, 'w:lineRule': 'auto' })),
      el('w:rPr', null, el('w:rFonts', { 'w:ascii': 'Consolas', 'w:hAnsi': 'Consolas', 'w:cs': 'Consolas' }), el('w:noProof'), el('w:sz', { 'w:val': Math.max(2, half - 2) }), el('w:szCs', { 'w:val': Math.max(2, half - 2) })),
    ),
    el(
      'w:style',
      { 'w:type': 'character', 'w:styleId': 'CodeChar' },
      el('w:name', { 'w:val': 'Code Char' }),
      el('w:basedOn', { 'w:val': 'DefaultParagraphFont' }),
      el('w:rPr', null, el('w:rFonts', { 'w:ascii': 'Consolas', 'w:hAnsi': 'Consolas', 'w:cs': 'Consolas' }), el('w:noProof'), el('w:shd', { 'w:val': 'clear', 'w:color': 'auto', 'w:fill': 'F3F4F6' })),
    ),
    el(
      'w:style',
      { 'w:type': 'character', 'w:styleId': 'Hyperlink' },
      el('w:name', { 'w:val': 'Hyperlink' }),
      el('w:basedOn', { 'w:val': 'DefaultParagraphFont' }),
      el('w:uiPriority', { 'w:val': 99 }),
      el('w:unhideWhenUsed'),
      el('w:rPr', null, el('w:color', { 'w:val': '0B57D0' }), el('w:u', { 'w:val': 'single' })),
    ),
    el(
      'w:style',
      { 'w:type': 'paragraph', 'w:styleId': 'ListParagraph' },
      el('w:name', { 'w:val': 'List Paragraph' }),
      el('w:basedOn', { 'w:val': 'Normal' }),
      el('w:uiPriority', { 'w:val': 34 }),
      el('w:qFormat'),
      el('w:pPr', null, el('w:spacing', { 'w:after': 80 }), el('w:ind', { 'w:left': 720 }), el('w:contextualSpacing')),
    ),
    ...['Header', 'Footer'].map((name) =>
      el(
        'w:style',
        { 'w:type': 'paragraph', 'w:styleId': name },
        el('w:name', { 'w:val': name.toLowerCase() }),
        el('w:basedOn', { 'w:val': 'Normal' }),
        el('w:uiPriority', { 'w:val': 99 }),
        el('w:unhideWhenUsed'),
        el('w:pPr', null, el('w:spacing', { 'w:after': 0, 'w:line': 240, 'w:lineRule': 'auto' })),
        el('w:rPr', null, el('w:color', { 'w:val': '59636E' }), el('w:sz', { 'w:val': Math.max(2, half - 4) }), el('w:szCs', { 'w:val': Math.max(2, half - 4) })),
      ),
    ),
    el('w:style', { 'w:type': 'table', 'w:default': 1, 'w:styleId': 'TableNormal' }, el('w:name', { 'w:val': 'Normal Table' }), el('w:uiPriority', { 'w:val': 99 }), el('w:semiHidden'), el('w:unhideWhenUsed'), el('w:tblPr', null, el('w:tblInd', { 'w:w': 0, 'w:type': 'dxa' }), el('w:tblCellMar', null, el('w:top', { 'w:w': 0, 'w:type': 'dxa' }), el('w:left', { 'w:w': 108, 'w:type': 'dxa' }), el('w:bottom', { 'w:w': 0, 'w:type': 'dxa' }), el('w:right', { 'w:w': 108, 'w:type': 'dxa' })))),
    el(
      'w:style',
      { 'w:type': 'table', 'w:styleId': 'TableGrid' },
      el('w:name', { 'w:val': 'Table Grid' }),
      el('w:basedOn', { 'w:val': 'TableNormal' }),
      el('w:uiPriority', { 'w:val': 39 }),
      el('w:pPr', null, el('w:spacing', { 'w:after': 0, 'w:line': 240, 'w:lineRule': 'auto' })),
      el(
        'w:tblPr',
        null,
        TABLE_BORDERS,
        el('w:tblCellMar', null, el('w:top', { 'w:w': 60, 'w:type': 'dxa' }), el('w:left', { 'w:w': 108, 'w:type': 'dxa' }), el('w:bottom', { 'w:w': 60, 'w:type': 'dxa' }), el('w:right', { 'w:w': 108, 'w:type': 'dxa' })),
      ),
      el('w:tblStylePr', { 'w:type': 'firstRow' }, el('w:rPr', null, el('w:b')), el('w:tcPr', null, el('w:shd', { 'w:val': 'clear', 'w:color': 'auto', 'w:fill': 'F3F4F6' }))),
    ),
  )}`;
}
