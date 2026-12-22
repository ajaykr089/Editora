---
"@editora/pii-redaction": minor
"@editora/plugins": minor
---

PII redaction finds values that it missed, and says what it cannot find.

- It reads values split by formatting (`jane<b>@acme.com</b>`), links and their addresses, image descriptions and tooltips.
- It finds IBANs.
- **Code is searched by default.** Pasted code is where API keys are. Turn it off with `skipInCodeBlocks: true`.
- The panel and the README say that it finds patterns only: names, addresses and other personal details have none, so a person still has to read the text.
