# @editora/react-native-forms

## 0.2.0

### Minor Changes

- c9af0a4: Forms with photos, files, signatures and locations, that can wait for a connection.

  - New fields `photo`, `file`, `signature` and `location`. `scan` on a text field reads bar codes and QR codes
  - `device` says what a form may use. `expoDevice` from `@editora/react-native-forms/expo` makes it from the Expo modules of your app
  - Drafts keep their photos when the app is closed, and photos taken when Android closed the app during its camera
  - `sendLater`, `formSender` and `<SendingList />` send forms with their photos through the outbox of `@editora/react-native-drafts`, and `answersOf` opens one again that your server did not take
  - `filesIn` and `mapFiles` find and change the files in answers, on your server too

- 148f45c: Answers as files, and a view to read them later.

  - `answersHtml` from `@editora/react-native-forms/results` writes a filled-in form as a page, with its photos and signatures, for a PDF or a Word file
  - `answersTable` makes columns and rows out of many answers, for CSV and Excel files and for `@editora/react-native-data-grid`. The parts of all orders are a table of their own, and several versions of a form fit into one
  - `readAnswers` gives labels and texts, to build a page of your own
  - `<FormAnswers />` shows answers that were sent
  - `createForm` takes `record` for such answers: their results stay as they were calculated then
  - The summary also shows a choice whose option is not known, by its value

- d4c518f: Forms made with SurveyJS, options from a server, and several languages in one form.

  - `readSurvey` from `@editora/react-native-forms/surveyjs` makes a form out of the JSON of SurveyJS, lists what is different, and turns answers into the shape SurveyJS has and back
  - `optionsFrom` loads the options of a `choice` or `choices`, also depending on another answer. `loadOptions` is for logins and lists of your own
  - Texts can be written in several languages: `label: { en: 'City', de: 'Stadt' }`. `inLanguage` gives a form in one of them
  - `checkAnswersWithOptions` compares answers with options from a server too. `checkAnswers` names those it could not compare in `unchecked`
  - `options` can be missing in the type `Field` now, and the types of forms take the kind of their texts: a form as you write it is a `FormDefinition`, one in a single language is a `FormDefinition<string>`
  - `useFormEngine` takes `about`: another one makes the engine anew
  - An example server without other packages, and an app for it

## 0.1.0

### Minor Changes

- 9985084: First release: forms described in JSON as native screens for React Native and Expo, without a WebView. 13 kinds of fields, conditions, repeated parts with sums, pages with progress, a summary before sending, and drafts that survive a crash. `checkAnswers` checks the same form again on a server.
