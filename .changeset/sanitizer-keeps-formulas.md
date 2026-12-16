---
"@editora/core": patch
---

Math formulas no longer lose their content on the next edit. The editor's default sanitizer, which runs on every input, had no MathML or SVG on its allowlist:
- a formula entered as MathML went blank as soon as anything else was typed;
- a LaTeX formula lost the MathML copy KaTeX writes for screen readers, and the SVG it uses for root signs, arrows and braces.

While the editor uses the default allowlist, its input sanitizing now keeps presentation MathML and the three SVG shapes KaTeX uses (`svg`, `path`, `line`). Scripts, event handlers, `foreignObject` and `use` are still removed. `sanitizeHTML()` and paste are unchanged: they still remove MathML and SVG.
