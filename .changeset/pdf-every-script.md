---
'@editora/pdf': minor
'@editora/plugins': patch
'@editora/document-manager': patch
---

PDFs hold Arabic, Hebrew, Hindi, Thai and other scripts as they should be read. Right-to-left text runs from the right, with lists, quotes and tables mirrored; the new `dir` option sets the direction when the first letter of a paragraph does not tell it. With the `harfbuzzjs` package passed as `fonts.shaper`, letters join and combine by the rules of the font. Thai, Lao, Burmese and Khmer lines break between words. Letters the code font lacks are written in the body font instead of "?".
