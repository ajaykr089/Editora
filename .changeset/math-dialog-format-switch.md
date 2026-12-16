---
"@editora/plugins": patch
---

Math dialog fixes:
- **Switching between LaTeX and MathML no longer keeps the other format's text.** MathML left in the LaTeX field was rendered as a string of tag names and could be inserted that way. Each format now keeps its own formula.
- **Text in the wrong format is caught.** MathML typed in LaTeX mode, or LaTeX typed in MathML mode, shows "This looks like MathML" (or LaTeX) with a button to switch, and Insert stays disabled.
- **Insert looks disabled when it is.**
- **Parentheses show in Chrome.** The MathML "Parentheses" template used `<mfenced>`, which Chrome and Edge draw without its fences. The template now writes a row with `<mo>` fences. Existing `<mfenced>` formulas are converted the same way when they are previewed or inserted.
