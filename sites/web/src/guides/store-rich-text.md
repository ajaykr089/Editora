An editor gives you a document. You have to save it as something: HTML, the editor's own JSON, or Markdown. The choice is easy to make on day one and expensive to change after a year of content.

To see the real differences, we took one short document and converted it to seven formats and back again.

## The test document

It is 375 characters of HTML, with things that ordinary documents contain: a centred line, a red word, underline and highlight, a numbered list that starts at 4, a subscript, a table with a merged header cell, and an image 320 pixels wide.

```html
<h2>Repair report</h2>
<p style="text-align:center">Status: <span style="color:#b91c1c">urgent</span>,
  <u>confirmed</u> and <mark>reviewed</mark>.</p>
<ol start="4"><li>Drain the tank</li><li>Replace H<sub>2</sub>O filter</li></ol>
<table>
  <tr><th colspan="2">Parts</th></tr>
  <tr><td>Valve</td><td>2</td></tr>
</table>
<p><img src="/tank.jpg" alt="Rust on the tank" width="320"></p>
```

## What each format lost

We used [the converter in this project](docs:content-tools/rich-text-convert) with its default settings. It reports what it could not carry over.

| Format | Characters | Lost on the way |
| --- | --- | --- |
| Markdown (GitHub style) | 204 | Colour, alignment, image size, merged cell |
| Editor.js | 720 | Colour, alignment, image size, merged cell. Underline, highlight and subscript need extra tools |
| Slate | 1,034 | The list's start number |
| Portable Text | 1,282 | Colour, alignment, image size, the list's start number. Highlight and subscript need schema entries |
| ProseMirror, basic schema | 1,390 | Colour, underline, highlight, subscript |
| Tiptap | 1,442 | Colour, unless you add its text style extension |
| Lexical | 3,082 | The image, unless you register an image node |

Two things stand out.

**The losses are about schemas, not about JSON.** Tiptap is built on ProseMirror, and it keeps the underline that the basic ProseMirror schema drops. What survives depends on which nodes and marks your editor has registered, so the same content can be safe in one app and lose text styles in another that uses the same library.

**A small loss can change the meaning.** Without subscript support, "H₂O" became "H2O", which is harmless. The same loss turns "10²" into "102". If your users write units, formulas or footnote marks, test those first.

## HTML

HTML is the only format here that every browser, email program and search engine reads without a converter. You can show it on a server with no editor installed, and if your editor disappears in five years, the content is still readable.

Its weak points are real. There are many ways to write the same thing, so comparing two versions is noisy. And it can carry scripts, so it must be sanitised.

Choose it for articles, product descriptions, help pages and anything else that is mainly read.

## The editor's JSON

JSON has one clear shape. It is easy to check, to compare, and to query ("find every document with this image"). Real-time collaboration works on a tree like this as well.

The price is that only your editor understands it. To show it you need a renderer, and a changed node name in a later version means migrating every stored document. Lexical's output here was eight times as long as the HTML, which matters little on disk but is worth knowing before you put it in a URL or a small database column.

Choose it when the document is part of an app: blocks with settings, mentions linked to users, shared editing.

## Markdown

Markdown is the shortest and the easiest to read in a diff. It is also the only one here that people can write by hand.

It simply has no way to say "centred", "red" or "two cells wide". Converters fall back to raw HTML for underline and highlight, and many Markdown renderers remove raw HTML for safety.

Choose it for developer notes, README files and text that goes to or comes from a language model. Do not choose it behind an editor with a colour button, because that button will quietly stop working on save. You can see the limits in [the Markdown editor](/markdown/).

## Rules that hold for all three

- **Sanitise on the server, when content is shown as well as when it is saved.** A check in the browser can be skipped by anyone who can send a request. JSON is not safe by itself either: a link in it can still be a `javascript:` address.
- **Store the version next to the content.** One extra column, such as `format: "html-1"`, makes a later migration possible without guessing.
- **Keep plain text beside it** for search and previews. Making it on save is cheap.
- **Do a round trip before you commit.** Take ten real documents, convert them to the format and back, and compare. Ten minutes of this shows more than any comparison table, ours included.

## If you are still unsure

Store HTML. It has the widest support, you can convert it to the others later, and the reverse trip from a small schema cannot bring back what was never saved.
