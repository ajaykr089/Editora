---
"@editora/react-native-forms": minor
---

Answers as files, and a view to read them later.

- `answersHtml` from `@editora/react-native-forms/results` writes a filled-in form as a page, with its photos and signatures, for a PDF or a Word file
- `answersTable` makes columns and rows out of many answers, for CSV and Excel files and for `@editora/react-native-data-grid`. The parts of all orders are a table of their own, and several versions of a form fit into one
- `readAnswers` gives labels and texts, to build a page of your own
- `<FormAnswers />` shows answers that were sent
- `createForm` takes `record` for such answers: their results stay as they were calculated then
- The summary also shows a choice whose option is not known, by its value
