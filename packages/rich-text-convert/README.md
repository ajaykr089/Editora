# @editora/rich-text-convert

Move content between rich-text editors. Converts **Tiptap / ProseMirror JSON, Lexical, Slate, Plate, Portable Text
(Sanity), Editor.js, HTML and Markdown** in any direction, and tells you exactly what could not be carried over
instead of silently dropping it. No dependencies, runs in Node and the browser, about 24 kB gzipped.

```js
import { convert } from '@editora/rich-text-convert';

const { output, warnings } = convert(tiptapJson, { to: 'lexical' });
// warnings: ['Lexical has no built-in image node; images were dropped (pass imageNodes: true if your editor registers one)']
```

The input format is detected when `from` is left out. JSON formats can be passed as objects or as JSON strings.

**Tiptap:** the output uses StarterKit plus Table, Image, TaskList/TaskItem, Subscript, Superscript and Highlight
when the content has them. Register those extensions, and pass `enableContentCheck: true`: without it, Tiptap
silently replaces content with a node or mark it does not know by an empty document.

## Formats

| `from` / `to` | What it is |
| --- | --- |
| `html` | HTML (body content; scripts, styles and forms are ignored) |
| `markdown` | CommonMark + GFM: tables, task lists, `~~strike~~`; marks Markdown lacks are written as `<u>`, `<sub>`, `<sup>`, `<mark>` |
| `tiptap` | `editor.getJSON()` with StarterKit names (`bulletList`, `codeBlock`, `bold`...), plus Table, Image, TaskList, Subscript, Superscript, Highlight |
| `prosemirror` | `doc.toJSON()` with prosemirror-schema-basic, -list and -tables names (`bullet_list`, `code_block`, `strong`...) |
| `lexical` | `editor.getEditorState().toJSON()` with the rich-text, list, link, code and table nodes |
| `slate` | Slate value using the element names from Slate's examples (`heading-one`, `bulleted-list`, `check-list-item`...) |
| `plate` | Plate value (`p`, `h1`, `ul`/`li`/`lic`, `code_block`/`code_line`, `a`, `img`...) |
| `portable-text` | Sanity Portable Text blocks, spans, decorators and link `markDefs` |
| `editorjs` | Editor.js `save()` output: paragraph, header, list (nested and 1.x string lists), checklist, quote, code, delimiter, image, table, raw |
| `ast` | The shared document tree every conversion goes through |

## What gets reported

Every format can hold headings, paragraphs, bold/italic/code, links, lists and code blocks. Beyond that they differ,
and each difference becomes a warning:

| Target | Loses | Warning says |
| --- | --- | --- |
| Lexical | Images (no core image node; `lexical: { imageNodes: true }` writes them for your own ImageNode); blocks inside quotes and list items are joined | `Lexical has no built-in image node...` |
| ProseMirror basic schema | Underline, strike, sub/superscript, highlight; task-list checkboxes | `The basic ProseMirror schema has no "underline" mark...` |
| Markdown | Merged table cells; block content inside table cells | `...table...` |
| Portable Text | Checkboxes, list start numbers, inline images; rules, images and tables become blocks your schema must define | `Portable Text lists have no start number...` |
| Editor.js | Code language; merged cells; mixed bullet/numbered nesting. Editor.js strips inline tags no tool allows: underline, highlight and inline code need the Underline, Marker and InlineCode tools, and strike, sub and superscript have no official tool | `Editor.js keeps "underline" only when the Underline (@editorjs/underline) inline tool is registered` |
| Slate / Plate | List start numbers; Plate checkboxes | `Slate lists have no start number...` |
| Tiptap, ProseMirror, Lexical, Slate, Plate, Portable Text, Editor.js | Page breaks (none has a standard page-break node). HTML keeps them as Editora's page-break `<div>`, which also breaks the page when printed; Markdown keeps them as that same raw HTML | `Page breaks were dropped; Lexical has no built-in page-break node` |
| Markdown, Portable Text, Editor.js | Text colours, sizes and fonts; alignment; image sizes. HTML, Lexical, Slate and Plate keep them | `Text colours, sizes and fonts were not kept` |
| Tiptap | Text colours, sizes and fonts, unless you pass `tiptap: { textStyle: true }`; alignment and image sizes are kept | `...pass tiptap: { textStyle: true }...` |
| Any but HTML and `ast` | Formulas (KaTeX, MathJax, MathML) become a line of text with superscripts and subscripts. HTML gets them as MathML, and [@editora/pdf](../pdf) typesets them, and [@editora/docx](../docx) makes them Word equations | `Fractions, roots and matrices in formulas were written on one line` |
| Any but HTML and `ast` | Indents, first-line indents and line heights; letters and roman numerals of lists | `Indents and line heights were not kept`, `Lists with letters or roman numerals were numbered` |
| Any | Unknown nodes (mentions, callouts, embeds...) are unwrapped to their text or dropped | `Unsupported block "callout" was unwrapped` |

Text styles are kept as `#rrggbb` colours, sizes in points and one font name, so they mean the same in every format.

Repeated warnings are collapsed (`... (12 times)`), so the list stays readable for a whole site migration.

## API

```ts
convert(input, { from?, to, tiptap?, lexical?, editorjs? }): { output, warnings: string[] }
detectFormat(input): Format
read(input, from?): Doc            // to the shared tree
write(doc, to, options?): unknown  // from the shared tree
```

| Option | | |
| --- | --- | --- |
| `tiptap.textStyle` | `false` | Write `textStyle` marks for colour, size and font. Turn it on when your editor has the TextStyle extensions; without them Tiptap rejects the content |
| `lexical.imageNodes` | `false` | Write `{ type: 'image', src, altText }` nodes |
| `lexical.horizontalRules` | `true` | Write `horizontalrule` nodes (HorizontalRuleNode from @lexical/react) |
| `editorjs.lists` | `'nested'` | `'strings'` writes @editorjs/list 1.x string items and a separate checklist block |

`read` + `write` let you change the content in between, for example rewriting image URLs during a migration:

```js
import { read, write } from '@editora/rich-text-convert';

const doc = read(post.body, 'portable-text');
const rewrite = (blocks) => blocks.forEach((block) => block.type === 'image' && (block.src = cdn(block.src)));
rewrite(doc.children);
const html = write(doc, 'html');
```

## CLI

```bash
npx @editora/rich-text-convert post.json --to markdown
npx @editora/rich-text-convert notes.md --to tiptap -o notes.json
cat state.json | npx @editora/rich-text-convert - --from lexical --to html --strict
```

Warnings go to stderr. `--strict` exits with code 1 when anything was lost, for migration scripts and CI.
`--lexical-images` and `--editorjs-strings` set the options above; `--help` lists everything.

## In a React Native app

For Word, PDF, Markdown and HTML on the phone, use [`@editora/react-native-documents`](https://www.npmjs.com/package/@editora/react-native-documents). To show
the HTML there, use [`@editora/react-native-viewer`](https://www.npmjs.com/package/@editora/react-native-viewer).

## Tested against the real editors

Besides round-trip tests for every format, the output was checked against the editors themselves (Tiptap 3.32,
Lexical 0.53, Slate 0.120, @portabletext/to-html 6):

- Tiptap's schema accepts our JSON, and it equals what Tiptap's own HTML import produces from the same HTML.
- The ProseMirror basic + list + tables schema accepts our `prosemirror` JSON.
- Lexical parses our state and re-exports it unchanged; its HTML export of it reads back as the same document.
- Slate's normalizer leaves our `slate` and `plate` values unchanged.
- @portabletext/to-html renders our Portable Text to the same document.

In a browser (the demo below), the output was also loaded into live Tiptap 3.32, Lexical 0.53 and Editor.js 2.31
editors, and what each editor saved back was read as the same document, apart from the losses reported as warnings.

If a document from your editor converts wrongly, please open an issue with the JSON.

## Demo

```bash
npm run build -w @editora/rich-text-convert
node packages/rich-text-convert/demo/server.mjs   # http://localhost:5194
```

Pick a sample or paste your own content, choose the target, and the page loads the result in the real editor (from
esm.sh) and checks that what the editor saves reads back as the same document.

## License

MIT
