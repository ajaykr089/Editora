---
"@editora/spell-check": minor
"@editora/plugins": minor
"@editora/core": patch
---

Spell check has a real dictionary, and no longer touches the document while it checks.

- The built-in English dictionary has about 92,000 words instead of 10,000, in American and British spelling, so ordinary words such as "onboarding", "workflows" and "colour" are not flagged any more. It is loaded when spell check is first opened. It is derived from SCOWL; the notices are in `DICTIONARY-LICENSE`.
- Suggestions no longer come from a list of common web search words, which had explicit terms in it.
- Checking used to wrap each word in a `<span>` inside the document, which could be saved with it. Words are now underlined without changing the HTML.
- Replacing a word is one undo step, keeps the formatting, and can be done for every occurrence at once.
- Addresses, file names, merge tags, mentions and names are left alone; the parts of hyphenated words and a misspelled first word of a sentence are now checked.
- New options: `words`, `dictionary` (another language or your own engine), `language`, `storageKey` and `onAddWord`.
- The panel sits beside the text instead of over it, is a sheet on phones, and both it and the right-click menu work from the keyboard.

Escape pressed in the text no longer closes spell check; press it in the panel, or use `F7`.
