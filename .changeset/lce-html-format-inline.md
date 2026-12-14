---
"@editora/light-code-editor": patch
---

Formatting HTML no longer changes what the page shows. Text and inline elements (`<b>`, `<a>`, `<code>`, `<img>`, `<button>`...) stay together on one line, with exactly the spaces they had: `<p>Hello <b>there</b>!</p>` used to come out over five lines and render as "Hello there !", and `Price:<strong>$5</strong>` as "Price: $5". Line breaks you typed in text are kept and re-indented. Short `<option>`, `<dt>`, `<dd>`, `<caption>`, `<figcaption>`, `<legend>` and `<summary>` elements now stay on one line.
