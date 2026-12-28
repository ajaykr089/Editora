---
title: React Native JSON forms
sidebar_label: Forms
sidebar_position: 12
description: "Forms described in JSON as native screens for React Native and Expo: conditions, repeated parts, calculations, pages, drafts, and the same checks on your server."
keywords: [react native forms, json forms react native, dynamic forms, form builder, conditional fields, multi step form, survey, inspection app, offline forms, expo]
---

# React Native JSON forms

**Package:** `@editora/react-native-forms`

Forms described in JSON, shown as native screens in React Native and Expo. Your server sends the questions; the app shows them, works out which ones apply, checks the answers and gives you plain data back. No WebView.

- **13 kinds of fields**: text, numbers, yes or no, one or several choices with a search, dates, times, ratings, sliders, lists of fields, results, notes and pictures
- **Conditions**: show, require or lock a field, or a whole page, depending on the answers
- **Repeated parts**, such as the items of an order, with sums and other calculations over them
- **Pages** with progress, and a summary to check before sending
- **Drafts** that survive when the app is closed or crashes
- **The same checks on your server**, from the same description
- Forms are data and never code, so a form from a server cannot run anything
- Stays quick with hundreds of fields: a key press redraws one field, not the form
- Dark mode, right-to-left, screen readers, large text, your own colors and words, other calendars
- No dependencies and no native code: works in Expo Go

## Install

```sh
npm install @editora/react-native-forms
```

## Show a form

```tsx
import { Form, type FormDefinition } from '@editora/react-native-forms';

const inspection: FormDefinition = {
  title: 'Vehicle return',
  pages: [
    {
      title: 'Vehicle',
      fields: [
        { name: 'plate', type: 'text', label: 'Number plate', required: true },
        { name: 'day', type: 'date', label: 'Returned on', max: 'today', default: 'today' },
        { name: 'damaged', type: 'yesno', label: 'Any damage?', required: true },
      ],
    },
    {
      title: 'Damage',
      showIf: { damaged: true },
      fields: [
        { name: 'where', type: 'choices', label: 'Where?', options: ['Front', 'Side', 'Back'], required: true },
        { name: 'what', type: 'text', label: 'What happened?', long: true },
      ],
    },
  ],
};

export function InspectionScreen({ send }: { send: (answers: object) => Promise<void> }) {
  return <Form form={inspection} summary onSubmit={send} />;
}
```

`<Form />` fills the space it is given and scrolls by itself, so don't put it in a `ScrollView`. `onSubmit` is only called when there is no error, with answers such as `{ plate: 'B AB 1234', day: '2026-12-28', damaged: false }`. Hidden fields are not among them.

With `layout="scroll"` all pages are on one screen. `startPage` begins on another page, and `onPage` tells you where the person is.

## Fields

Each field has a `name`, which is the name of its answer, and can have a `label`, a `hint` and `showIf`. Fields with an answer also take `required`, `readOnly`, `default` and `checks`.

| `type` | Answer | More settings |
| --- | --- | --- |
| `text` | Text | `long`, `format` (`email`, `url`, `phone`), `minLength`, `maxLength`, `placeholder` |
| `number` | Number | `min`, `max`, `decimals`, `placeholder` |
| `yesno` | `true` or `false` | |
| `choice` | The value of the option | `options`, `menu` |
| `choices` | A list of values | `options`, `minChoices`, `maxChoices`, `menu` |
| `date` | `YYYY-MM-DD` | `min`, `max`, `placeholder` |
| `time` | `HH:MM` | `min`, `max`, `step` in minutes (5), `placeholder` |
| `rating` | Whole number | `min` (1), `max` (5), `look` (`stars`, `numbers`), `lowLabel`, `highLabel` |
| `slider` | Number | `min`, `max`, `step` (1), `lowLabel`, `highLabel` |
| `list` | A list of rows | `fields`, `minRows`, `maxRows` |
| `result` | Number | `value`, a calculation |
| `note` | None | `text` |
| `picture` | None | `source`, `description`, `ratio` |

Options are texts, or `{ value, label }`. With more than 8, they open as a list with a search; `menu` decides that yourself.

`min`, `max` and `default` of a date can count from today: `today`, `today+14`, `today-6m`, `today-18y`.

Numbers are typed the way people write them where they live: `1,5` in German is `1.5`.

A slider has no answer until it is touched, so nobody sends a number they never chose.

## Conditions

`showIf`, `required` and `readOnly` take a condition:

```ts
import type { Condition } from '@editora/react-native-forms';

export const simple: Condition = { damaged: true };
export const compared: Condition = { age: { atLeast: 18, under: 65 } };
export const both: Condition = { damaged: true, where: { includes: 'Front' } };
export const either: Condition = { any: [{ country: 'DE' }, { country: { oneOf: ['AT', 'CH'] } }] };
export const fields: Condition = { end: { under: { field: 'start' } } };
```

The tests are `is`, `not`, `over`, `under`, `atLeast`, `atMost`, `oneOf`, `includes` and `answered`. `all`, `any` and `not` combine them. `showIf` also works for a page.

A hidden field has no answer, for conditions and calculations too. What was typed comes back when the field does.

`checks` are errors of your own:

```ts
import type { Field } from '@editora/react-native-forms';

export const end: Field = {
  name: 'end',
  type: 'date',
  label: 'Last day',
  checks: [{ if: { end: { under: { field: 'start' } } }, say: 'This is before the first day.' }],
};
```

## Repeated parts and calculations

```ts
import type { Field } from '@editora/react-native-forms';

export const order: Field[] = [
  {
    name: 'parts',
    type: 'list',
    label: 'Parts',
    minRows: 1,
    fields: [
      { name: 'part', type: 'text', label: 'Part', required: true },
      { name: 'count', type: 'number', label: 'Count', decimals: 0 },
      { name: 'price', type: 'number', label: 'Price', decimals: 2 },
      { name: 'sum', type: 'result', label: 'Sum', value: { multiply: ['count', 'price'] } },
    ],
  },
  { name: 'total', type: 'result', label: 'Total', value: { round: { sum: 'parts', of: 'sum' }, to: 2 } },
];
```

Calculations are `add`, `subtract`, `multiply`, `divide`, `round`, `least`, `most`, `when`, and over a list `sum`, `average` and `count`, each with an optional `where`. Inside a row, a name means the field of that row first, then one of the form.

## Check the answers on your server

An app can be changed, so check again where the answers arrive. This part needs neither React nor React Native:

```ts
import { checkAnswers, type FormDefinition } from '@editora/react-native-forms/engine';

export function receive(form: FormDefinition, body: unknown) {
  const { answers, errors } = checkAnswers(form, body);
  if (errors.length) return { status: 422, errors: Object.fromEntries(errors.map((error) => [error.at, error.message])) };
  return { status: 200, answers };
}
```

`answers` has only what belongs to the form: unknown names and hidden fields are left out, and results are calculated anew.

"Today" on your server can be another day than on the phone. If your forms use it, pass the day of the person: `checkAnswers(form, body, { today: '2026-12-28' })`.

Give errors back from `onSubmit` to show them at their fields:

```tsx
import { Form, type FormDefinition } from '@editora/react-native-forms';

export function Sent({ form }: { form: FormDefinition }) {
  return (
    <Form
      form={form}
      onSubmit={async (answers) => {
        const reply = await fetch('https://example.com/inspections', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(answers) });
        if (reply.status === 422) return { errors: (await reply.json()).errors };
        if (!reply.ok) throw new Error('Not sent');
      }}
    />
  );
}
```

The names are those of the fields, and `parts[0].count` in a list. If `onSubmit` throws, for instance without a connection, the form says that it could not be sent, and keeps the answers for another try.

## Forms from a server

A form that is wrong throws a `FormError` when it is shown. Check it when it arrives:

```ts
import { findProblems, type FormDefinition } from '@editora/react-native-forms/engine';

export async function loadForm(url: string): Promise<FormDefinition> {
  const form = await (await fetch(url)).json();
  const problems = findProblems(form);
  if (problems.length) throw new Error(problems.map(({ at, message }) => `${at}: ${message}`).join('\n'));
  return form;
}
```

It finds unknown kinds of fields, names that are used twice, conditions on fields that don't exist, calculations that go in circles and more, each with its place, such as `pages[0].fields[2].showIf`. Settings it does not know are left alone, so that an older version of your app can still show a newer form. Check the spelling of yours with the TypeScript type `FormDefinition`.

A form may hold up to 1,000 rows in a list, and results may build on each other 500 deep.

## Drafts

`<DraftForm />` keeps what was entered. It uses [@editora/react-native-drafts](./drafts.md) and a storage you choose:

```sh
npx expo install @react-native-async-storage/async-storage
npm install @editora/react-native-drafts
```

```tsx
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createDrafts } from '@editora/react-native-drafts';
import { DraftForm, type Answers, type FormDefinition, type FormDraft } from '@editora/react-native-forms';

const drafts = createDrafts<FormDraft>({ storage: AsyncStorage });

export function CarForm({ carId, form, send }: { carId: string; form: FormDefinition; send: (answers: Answers) => Promise<void> }) {
  return <DraftForm drafts={drafts} draftKey={`return-${carId}`} form={form} summary onSubmit={send} />;
}
```

Someone who comes back is asked whether to go on or start again, and continues on the same page. `resume="always"` goes on without asking. The draft is removed once `onSubmit` has worked.

Give the form a new `version` when its questions change. Answers that still fit are kept, and the person is told to look at them again.

Drafts are stored as your storage stores them, and AsyncStorage does not encrypt. For health data and the like, use one that does.

## The back button of Android

The form does not take it over, as only you know what else is open. This goes one page back:

```tsx
import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';
import { Form, type FormDefinition, type FormHandle } from '@editora/react-native-forms';

export function WithBack({ form }: { form: FormDefinition }) {
  const handle = useRef<FormHandle>(null);
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => handle.current?.back() ?? false);
    return () => listener.remove();
  }, []);
  return <Form ref={handle} form={form} />;
}
```

The handle also has `submit()`, `focus(name)` and `engine`.

## Your own fields and looks

`renderField` draws a field in your own way. Return `undefined` for those that stay as they are:

```tsx
import { Switch, Text, View } from 'react-native';
import { Form, type FormDefinition } from '@editora/react-native-forms';

export function WithSwitches({ form }: { form: FormDefinition }) {
  return (
    <Form
      form={form}
      renderField={({ state, set, leave }) => state.field.type !== 'yesno' ? undefined : (
        <View>
          <Text>{state.field.label}</Text>
          <Switch value={state.value === true} onValueChange={(on) => { set(on); leave(); }} accessibilityLabel={state.field.label} />
          {state.error ? <Text>{state.error}</Text> : null}
        </View>
      )}
    />
  );
}
```

`theme` takes `colors` (`background`, `surface`, `text`, `mutedText`, `border`, `primary`, `danger`), `radius`, `fontSize`, `fontFamily` and `boldFontFamily`. The form follows the phone's dark mode, or `colorScheme`. If a color you choose would be hard to read, the form uses a stronger shade of it for texts.

`labels` replaces every word the form says itself:

```tsx
import { Form, type FormDefinition } from '@editora/react-native-forms';

export const German = ({ form }: { form: FormDefinition }) => (
  <Form
    form={form}
    locale="de-DE"
    labels={{ next: 'Weiter', back: 'Zurück', submit: 'Senden', required: 'Bitte ausfüllen.', max: (value) => `Höchstens ${value}.` }}
  />
);
```

`locale` decides how dates, times and numbers are written, and on which day a week begins. `calendar` shows dates in another calendar, such as `persian`; answers stay `YYYY-MM-DD`.

`bottomInset` keeps space for the home bar: pass the bottom inset of `react-native-safe-area-context`.

## Without the screens

`createForm(form)` from `@editora/react-native-forms/engine` is the form without its looks: `state(id)`, `set(id, value)`, `answers()`, `check()` and `watch(id, run)`. Use it to test your forms, or to draw them yourself.

## Not there yet

Taking photos, choosing files, signatures and reading forms made with SurveyJS. Until then, `renderField` can draw a field of your own in place of a text field.
