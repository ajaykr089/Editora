---
"@editora/react-native-forms": minor
---

Forms made with SurveyJS, options from a server, and several languages in one form.

- `readSurvey` from `@editora/react-native-forms/surveyjs` makes a form out of the JSON of SurveyJS, lists what is different, and turns answers into the shape SurveyJS has and back
- `optionsFrom` loads the options of a `choice` or `choices`, also depending on another answer. `loadOptions` is for logins and lists of your own
- Texts can be written in several languages: `label: { en: 'City', de: 'Stadt' }`. `inLanguage` gives a form in one of them
- `checkAnswersWithOptions` compares answers with options from a server too. `checkAnswers` names those it could not compare in `unchecked`
- `options` can be missing in the type `Field` now, and the types of forms take the kind of their texts: a form as you write it is a `FormDefinition`, one in a single language is a `FormDefinition<string>`
- `useFormEngine` takes `about`: another one makes the engine anew
- An example server without other packages, and an app for it
