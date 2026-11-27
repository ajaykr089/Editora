# @editora/pdf

Write PDFs with real text from rich-text content, in the browser or Node, with **no dependencies**. Text can be
selected, searched and copied, and links can be clicked. It takes the same document tree as
[@editora/docx](../docx), so with [@editora/rich-text-convert](../rich-text-convert) it works from Tiptap,
ProseMirror, Lexical, Slate, Plate, Portable Text, Editor.js, HTML and Markdown.

```js
import { writePdf } from '@editora/pdf';
import { read } from '@editora/rich-text-convert';

const { data, pageCount, warnings } = await writePdf(read(editor.getHTML(), 'html'), { title: 'Report', page: 'a4' });
download(new Blob([data], { type: 'application/pdf' }), 'report.pdf');
```

**Status: in development, not published yet.** What works today:

- Headings, paragraphs, bold, italic, underline, strike, inline code, highlight, subscript and superscript.
- Bulleted, numbered (with start numbers) and task lists, nested; quotes; code blocks that keep indentation and wrap
  long lines; horizontal rules; page breaks.
- Lines break between words, after hyphens and at soft hyphens; words longer than a line are cut. Headings stay with
  what follows them, and a paragraph never leaves one line alone at the top or bottom of a page.
- Links to `http(s)`, `mailto`, `tel` and `ftp` URLs are clickable. Relative links are clickable when you pass
  `baseUrl`. Script and data URLs never are.
- Every piece of text is marked with the structure element it belongs to, and decorations are marked as artifacts,
  ready for the tagged (PDF/UA) output that comes next.
- The same input always gives the same bytes, unless you pass `date`.

Not yet: images and tables (alt text and cells one after another for now, with a warning), embedded fonts for text
beyond Western European languages (other characters become "?" with a warning), the structure tree, bookmarks,
headers, footers and page numbers.

## Options

| Option | Default | |
| --- | --- | --- |
| `title`, `author`, `subject`, `keywords` | title: the first heading | Document information |
| `lang` | `en-US` | Document language |
| `page` | `letter` | `letter`, `a4`, or `{ width, height }` in points |
| `margin` | `72` | Points; one number or `{ top, right, bottom, left }` |
| `font` | `Helvetica` | `Helvetica`, `Times` or `Courier`; code uses Courier |
| `fontSize`, `lineHeight` | `11`, `1.35` | |
| `baseUrl` | | Resolves relative links |
| `date` | | Stored as the creation date |
| `compress` | `true` | `false` writes readable content streams, for debugging |

## License

MIT
