---
"@editora/document-manager": minor
"@editora/plugins": minor
"@editora/core": minor
"@editora/comments": patch
---

The document manager reads and writes real Word and PDF files.

- **PDF export** writes text that can be selected, searched and read aloud, with headings, links and bookmarks. It used to be a picture of the page.
- **Word import and export** keep links, pictures, merged cells, colours, sizes, fonts, alignment and comments. Many of these were lost before.
- An import is one step that Undo takes back, and the button works on its own editor when there are several on the page. The import used to skip the undo history.
- A card says what could not be kept, and gives the reason when a file cannot be read or made. A server that fails is no longer hidden.
- A PDF with text its fonts cannot show is not saved without asking: the browser's print dialog is offered instead.
- Files are named after the first heading instead of always `document`. New options: `fileName`, `word`, `pdf`, `wordImport`, `onImport`, `onExport` and `labels`, for one editor or for all.
- mammoth, docx, jsPDF and html2canvas are no longer installed.
