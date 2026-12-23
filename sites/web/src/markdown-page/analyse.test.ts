import assert from "node:assert/strict";
import { test } from "node:test";
import { analyse, contentsList, createSlugger, plainText } from "./analyse.ts";
import { decode, markdownFile, nameFromHeading, safeName } from "./files.ts";
import { templates } from "./templates.ts";

const messages = (md: string) =>
  analyse(md).problems.map((p) => `${p.line + 1}: ${p.message}`);

test("headings: levels, lines, markup and anchors", () => {
  const { headings } = analyse(
    "# The *big* `code` title #\n\nText\n\nSetext one\n---\n\n## Same\n## Same\n",
  );
  assert.deepEqual(
    headings.map((h) => [h.level, h.text, h.line, h.slug]),
    [
      [1, "The big code title", 0, "the-big-code-title"],
      [2, "Setext one", 4, "setext-one"],
      [2, "Same", 7, "same"],
      [2, "Same", 8, "same-1"],
    ],
  );
});

test("anchors follow GitHub's rules", () => {
  const slug = createSlugger();
  assert.equal(slug("What's new in 2.0?"), "whats-new-in-20");
  assert.equal(slug("Größe & Maß"), "größe--maß");
  assert.equal(slug("a"), "a");
  assert.equal(slug("a"), "a-1");
  assert.equal(slug("a"), "a-2");
  assert.equal(slug("a-1"), "a-1-1");
});

test("code, front matter and comments are not read", () => {
  const md = [
    "---",
    "title: x",
    "---",
    "",
    "```md",
    "# not a heading",
    "[bad]()",
    "```",
    "",
    "<!-- # no",
    "[bad]() -->",
    "",
    "    # indented code",
    "",
    "Text with `[bad]()` in code.",
  ].join("\n");
  const result = analyse(md);
  assert.deepEqual(result.headings, []);
  assert.deepEqual(result.problems, []);
});

test("a rule is not a heading, nor is a table's row of dashes", () => {
  assert.deepEqual(analyse("Text\n\n---\n\nMore").headings, []);
  assert.deepEqual(analyse("| a |\n| --- |\n| b |").headings, []);
  assert.deepEqual(analyse("a | b\n--- | ---\nc | d\n").problems, []);
});

test("problems", () => {
  assert.deepEqual(messages("# A\n\n### C"), [
    "3: Heading level jumps from H1 to H3.",
  ]);
  assert.deepEqual(messages("# A\n\n# B"), [
    "3: A second H1. A page usually has one.",
  ]);
  assert.deepEqual(messages("##Two"), [
    "1: Add a space after # to make this a heading.",
  ]);
  assert.deepEqual(messages("#hashtag and #123"), []);
  assert.deepEqual(messages("![](a.png)"), [
    "1: This image has no description (alt text).",
  ]);
  assert.deepEqual(messages("[text]()"), ["1: This link has no address."]);
  assert.deepEqual(messages("[text][nope]"), [
    "1: No address is defined for the reference [nope].",
  ]);
  assert.deepEqual(messages("[text][Yes]\n\n[yes]: https://example.com"), []);
  assert.deepEqual(messages("Note[^1]"), ["1: The footnote [^1] has no note."]);
  assert.deepEqual(messages("[^1]: alone"), [
    "1: Nothing refers to the footnote [^1].",
  ]);
  assert.deepEqual(messages("Note[^1]\n\n[^1]: here"), []);
  assert.match(
    messages("a\n\n```js\nlet x")[0],
    /^3: This code block is never/,
  );
  assert.match(
    messages("| a | b |\n| - | - |\n| 1 | 2 | 3 |")[0],
    /^3: This row/,
  );
  assert.deepEqual(messages("| a | b |\n| - | - |\n| `x\\|y` | 2 |"), []);
});

test("links inside the page", () => {
  assert.deepEqual(
    messages("## Größe\n\n[a](#größe) [b](#gr%C3%B6%C3%9Fe)"),
    [],
  );
  assert.deepEqual(messages("[a](#nowhere)"), [
    "1: No heading matches the link #nowhere.",
  ]);
  assert.deepEqual(messages('<a id="here"></a>\n\n[a](#here)'), []);
  assert.deepEqual(messages("[wiki](https://e.org/A_(b)) and [t](x 'y')"), []);
});

test("counts", () => {
  const r = analyse(
    "One [two](x) three.\n\n[![badge](b.svg)](https://e.org) ![pic](p.png)",
  );
  assert.equal(r.links, 2);
  assert.equal(r.images, 2);
  assert.equal(r.minutes, 1);
  assert.equal(analyse("").minutes, 0);
  assert.equal(analyse("你好世界").words, 4);
});

test("contents list", () => {
  const { headings } = analyse("# T\n## A\n### B [x]\n## C");
  assert.equal(
    contentsList(headings),
    "- [A](#a)\n  - [B \\[x\\]](#b-x)\n- [C](#c)",
  );
  // The list it makes must itself pass the checks.
  assert.deepEqual(
    messages(`# T\n\n${contentsList(headings)}\n\n## A\n### B [x]\n## C`),
    [],
  );
});

test("file names", () => {
  assert.equal(safeName("../../etc/passwd.md"), "etc passwd");
  assert.equal(safeName("README.md"), "README");
  assert.equal(safeName('a:b*c?"d'), "a b c d");
  assert.equal(safeName("con"), "con-file");
  assert.equal(safeName("..."), "");
  assert.equal(safeName("notes\u202Egpj.md"), "notes gpj");
  assert.equal(nameFromHeading("What's new, v2.0?"), "what-s-new-v2-0");
  assert.equal(nameFromHeading("日本語 メモ"), "日本語-メモ");
  assert.equal(nameFromHeading(undefined), "untitled");
  assert.ok([...safeName("é".repeat(400))].length <= 100);
});

test("decoding and line endings", () => {
  const utf8 = new TextEncoder();
  assert.equal(decode(utf8.encode("\ufeffhéllo")), "héllo");
  assert.equal(decode(new Uint8Array([0xff, 0xfe, 0x41, 0x00])), "A");
  assert.equal(decode(new Uint8Array([0x68, 0xe9, 0x6c])), null);
  assert.equal(decode(new Uint8Array([0x41, 0x00, 0x42])), null);
  assert.equal(markdownFile("a\nb\n", true), "a\r\nb\r\n");
  assert.equal(markdownFile("a\nb", false), "a\nb");
});

test("plain text keeps snake_case", () => {
  assert.equal(
    plainText("a snake_case_name and _this_ too"),
    "a snake_case_name and this too",
  );
});

test("every template is free of problems", () => {
  for (const t of templates)
    assert.deepEqual(messages(t.text()), [], `template: ${t.id}`);
});
