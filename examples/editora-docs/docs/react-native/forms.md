---
title: React Native JSON forms
sidebar_label: Forms
sidebar_position: 12
description: "Forms described in JSON as native screens for React Native and Expo: conditions, repeated parts, photos, signatures, bar codes, offline sending, answers as PDF and Excel, forms from SurveyJS, and the same checks on your server."
keywords: [react native forms, json forms react native, dynamic forms, form builder, conditional fields, multi step form, survey, inspection app, offline forms, photo upload, signature, bar code scanner, surveyjs react native, form to pdf, form to excel, expo]
---

# React Native JSON forms

**Package:** `@editora/react-native-forms`

Forms described in JSON, shown as native screens in React Native and Expo. Your server sends the questions; the app shows them, works out which ones apply, checks the answers and gives you plain data back. No WebView.

- **17 kinds of fields**: text, numbers, yes or no, one or several choices with a search, dates, times, ratings, sliders, photos, files, signatures, locations, lists of fields, results, notes and pictures. Text fields can read bar codes and QR codes
- **Conditions**: show, require or lock a field, or a whole page, depending on the answers
- **Repeated parts**, such as the items of an order, with sums and other calculations over them
- **Pages** with progress, and a summary to check before sending
- **Drafts** that survive when the app is closed or crashes, with their photos
- **Sending later**: without a connection, a form waits on the phone and is sent with its photos once there is one
- **Results as files**: a filled-in form as a PDF with its photos and signatures, many answers as CSV or Excel, and a view to read old answers
- **The same checks on your server**, from the same description
- **Options from your server**, also depending on another answer, such as the cities of a country
- **Several languages** in one form
- **Forms made with SurveyJS** can be read, with a list of what is different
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
| `text` | Text | `long`, `format` (`email`, `url`, `phone`), `minLength`, `maxLength`, `placeholder`, `scan` |
| `number` | Number | `min`, `max`, `decimals`, `placeholder` |
| `yesno` | `true` or `false` | |
| `choice` | The value of the option | `options` or `optionsFrom`, `menu` |
| `choices` | A list of values | `options` or `optionsFrom`, `minChoices`, `maxChoices`, `menu` |
| `date` | `YYYY-MM-DD` | `min`, `max`, `placeholder` |
| `time` | `HH:MM` | `min`, `max`, `step` in minutes (5), `placeholder` |
| `rating` | Whole number | `min` (1), `max` (5), `look` (`stars`, `numbers`), `lowLabel`, `highLabel` |
| `slider` | Number | `min`, `max`, `step` (1), `lowLabel`, `highLabel` |
| `photo` | A list of [files](#photos-files-signatures-and-locations) | `min`, `max`, `from` (`camera`, `gallery`) |
| `file` | A list of files | `min`, `max`, `types`, `maxSize` in MB |
| `signature` | A drawing | `typing` (`true`) |
| `location` | `{ latitude, longitude, accuracy, at }` | |
| `list` | A list of rows | `fields`, `minRows`, `maxRows` |
| `result` | Number | `value`, a calculation |
| `note` | None | `text` |
| `picture` | None | `source`, `description`, `ratio` |

Options are texts, or `{ value, label }`. With more than 8, they open as a list with a search; `menu` decides that yourself.

`min`, `max` and `default` of a date can count from today: `today`, `today+14`, `today-6m`, `today-18y`.

Numbers are typed the way people write them where they live: `1,5` in German is `1.5`.

A slider has no answer until it is touched, so nobody sends a number they never chose.

## Photos, files, signatures and locations

React Native has no camera of its own, so you say what the form may use. With Expo, install only what your forms need:

```sh
npx expo install expo-image-picker expo-file-system expo-document-picker expo-location expo-camera react-native-svg
npm install @editora/react-native-signature
```

```tsx
import * as Camera from 'expo-camera';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as signature from '@editora/react-native-signature';
import { Form, type FormDefinition, type FormDevice } from '@editora/react-native-forms';
import { expoDevice } from '@editora/react-native-forms/expo';

export const device: FormDevice = { ...expoDevice({ ImagePicker, DocumentPicker, Location, Camera, FileSystem }), signature };

const handover: FormDefinition = {
  pages: [{
    fields: [
      { name: 'serial', type: 'text', label: 'Serial number', scan: true },
      { name: 'photos', type: 'photo', label: 'Photos', min: 1, max: 5, required: true },
      { name: 'papers', type: 'file', label: 'Papers', types: ['application/pdf', 'image/*'], maxSize: 10 },
      { name: 'where', type: 'location', label: 'Where is it?' },
      { name: 'customer', type: 'signature', label: 'Customer', required: true },
    ],
  }],
};

export const Handover = ({ send }: { send: (answers: object) => Promise<void> }) => <Form form={handover} device={device} onSubmit={send} />;
```

| Module | For |
| --- | --- |
| `expo-image-picker` | `photo` |
| `expo-document-picker` | `file` |
| `expo-location` | `location` |
| `expo-camera` | `scan` of a text field. `true` for all codes, or a list such as `['qr', 'ean13']` |
| `expo-file-system` | The photos of [drafts](#drafts) and of [forms that wait](#send-later) |
| `@editora/react-native-signature` | `signature` |

Set the texts with which the phone asks for the camera and the location in your `app.json`, as the pages of these modules say. When someone refuses, the form says so and shows a button to the settings. A field whose module is missing says that this version of the app cannot fill it in, so leave it out or don't require it for older apps.

An answer of `photo` or `file` is a list of `{ uri, name, type, size, width, height }`. `uri` is where the file lies **on the phone**: upload it, and put its new address there before you send the answers. [`sendLater`](#send-later) does that, or do it yourself:

```ts
import { filesIn, mapFiles, type Answers, type FileAnswer, type FormDefinition } from '@editora/react-native-forms';

export async function uploadAll(form: FormDefinition, answers: Answers, upload: (file: FileAnswer) => Promise<string>) {
  const addresses = new Map<string, string>();
  for (const { at, file } of filesIn(form, answers)) addresses.set(at, await upload(file));
  return mapFiles(form, answers, (file, at) => ({ ...file, uri: addresses.get(at)! }));
}
```

Photos are JPEG files with a quality of 0.7; `expoDevice(modules, { quality: 0.9 })` changes that.

The iPhone simulator has no camera, and "Take a photo" closes the app there. Choose photos from its gallery, or try the camera on a phone.

A signature is a drawing and no picture: small, and sharp at every size. `toPng` and `toSvg` from [`@editora/react-native-signature/drawing`](./signature.md) make a picture of it, on your server too. People can also type their name, which is then in `typed.text`; `typing: false` asks for a drawing.

Without Expo, give functions of your own: `takePhoto`, `choosePhotos`, `chooseFiles`, `locate`, a `Scanner` component and `files`. Throw `noAccess()` when the person does not allow something. The type `FormDevice` says what each gets and gives.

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

For photos and files, it checks how many there are, and the type and size the app has named. Your server has to look at the files themselves, and at whether each `uri` is an address it gave out: don't load or show others.

[Options from a server](#options-from-a-server) are not in the form, so `checkAnswers` names the fields it could not compare in `unchecked`. `checkAnswersWithOptions` compares them too:

```ts
import { checkAnswersWithOptions, type FormDefinition } from '@editora/react-native-forms/engine';

export async function receiveAddress(form: FormDefinition, body: unknown, citiesOf: (country: string | null) => Promise<{ id: string; name: string }[]>) {
  return checkAnswersWithOptions(form, body, {
    loadOptions: async ({ url }) => ({ data: { cities: await citiesOf(new URL(url).searchParams.get('country')) } }),
  });
}
```

`url` holds answers from outside, so take the options from your own data as here, or fetch only addresses you know. It asks for at most 50 lists; fields beyond that stay in `unchecked`. If a list can't be loaded, it throws.

[`example/server.mjs`](https://github.com/ajaykr089/Editora/blob/main/packages/react-native-forms/example/server.mjs) is a whole small server without other packages: it gives out a form and its cities, takes photos, and checks the answers. [`example/FromServer.js`](https://github.com/ajaykr089/Editora/blob/main/packages/react-native-forms/example/FromServer.js) is the app for it.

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

Photos and files need `expo-file-system` in your [`device`](#photos-files-signatures-and-locations). They are copied into the documents of the app at once, as those of a picker are only there for a while. On Android, the system can close an app while its camera is open; the photo is added when the person goes on with the draft.

**After `onSubmit` has worked, the draft and its copies are removed.** So upload the photos in `onSubmit`, or give the form to [`sendLater`](#send-later), which makes copies of its own. A draft that `maxAge` of the drafts package lets expire leaves its copies on the phone: they are in the folder `forms` in the documents of the app, or the `folder` you give to `expoDevice`.

Someone who comes back is asked whether to go on or start again, and continues on the same page. `resume="always"` goes on without asking. The draft is removed once `onSubmit` has worked.

Give the form a new `version` when its questions change. Answers that still fit are kept, and the person is told to look at them again.

Drafts are stored as your storage stores them, and AsyncStorage does not encrypt. For health data and the like, use one that does.

## Send later

Where there is no connection, a form can wait on the phone. The outbox of [@editora/react-native-drafts](./drafts.md) keeps it with its photos, sends it when it can, and goes on at the third photo if the app was closed after the second:

```ts
// outbox.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import * as FileSystem from 'expo-file-system';
import { checkResponse, createOutbox } from '@editora/react-native-drafts';
import { formSender } from '@editora/react-native-forms';
import { expoFiles } from '@editora/react-native-forms/expo';

export const outbox = createOutbox({
  storage: AsyncStorage,
  files: expoFiles(FileSystem, 'outbox'),
  network: (listener) => NetInfo.addEventListener(({ isConnected }) => listener(isConnected !== false)),
  handlers: {
    handover: formSender({
      // Each photo and file. Gives its address on your server.
      upload: async (file, { id, signal }) => {
        const body = new FormData();
        body.append('file', { uri: file.uri, name: file.name, type: file.type } as unknown as Blob);
        const reply = checkResponse(await fetch('https://example.com/files', { method: 'POST', headers: { 'Idempotency-Key': id }, body, signal }));
        return (await reply.json()).url;
      },
      // Then the answers, with these addresses in place of those on the phone.
      send: async (answers, { id, signal }) => {
        checkResponse(await fetch('https://example.com/handovers', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': id }, body: JSON.stringify(answers), signal }));
      },
    }),
  },
});
```

```tsx
import { ScrollView } from 'react-native';
import { answersOf, Form, SendingList, sendLater, type FormDefinition, type FormDevice, type FormJob } from '@editora/react-native-forms';
import { outbox } from './outbox';

export function NewHandover({ form, device, onDone }: { form: FormDefinition; device: FormDevice; onDone: () => void }) {
  return <Form form={form} device={device} onSubmit={async (answers) => { await sendLater(outbox, 'handover', form, answers); onDone(); }} />;
}

/** What is not sent yet. Shows nothing when there is nothing. */
export const Waiting = ({ onOpen }: { onOpen: (job: FormJob) => void }) => <ScrollView><SendingList outbox={outbox} onOpen={onOpen} /></ScrollView>;

/** A form your server did not take, opened again to change it. */
export function Correct({ job, form, device, onDone }: { job: FormJob; form: FormDefinition; device: FormDevice; onDone: () => void }) {
  return (
    <Form
      form={form}
      device={device}
      answers={answersOf(job)}
      onSubmit={async (answers) => {
        await sendLater(outbox, 'handover', form, answers);
        await outbox.remove(job.id);
        onDone();
      }}
    />
  );
}
```

`sendLater` resolves once the form is kept, not when it is sent. So errors of your server cannot be shown at the fields any more: it waits in the list as "Not sent", with the reason. `<SendingList />` shows each form with how far its photos are, "Try again", and with `onOpen` and `onRemove` buttons to change or delete it.

`answersOf` needs `@editora/react-native-drafts` 0.2 or later.

## Read answers later, and make files of them

`<FormAnswers />` shows answers that were sent, without anything to fill in. It does not scroll by itself, so put it into a `ScrollView`:

```tsx
import { ScrollView } from 'react-native';
import * as signature from '@editora/react-native-signature';
import { FormAnswers, type Answers, type FormDefinition } from '@editora/react-native-forms';

export const Sent = ({ form, answers }: { form: FormDefinition; answers: Answers }) => (
  <ScrollView contentContainerStyle={{ padding: 16 }}>
    <FormAnswers form={form} answers={answers} device={{ signature }} />
  </ScrollView>
);
```

Results stay as they were calculated when the form was sent. Keep the old versions of a form, and show answers with the one they were given to: a question that is gone from the form is not shown. `onlyAnswered` leaves out fields without an answer.

### A filled-in form as a PDF

`answersHtml` writes the form as a page, with its photos and signatures. [@editora/react-native-documents](./documents.md) makes a PDF or a Word file of it on the phone:

```tsx
import { exportPdf } from '@editora/react-native-documents/pdf';
import { loadImage, shareDocument } from '@editora/react-native-documents/expo';
import { toSvg } from '@editora/react-native-signature/drawing';
import type { Answers, FormDefinition } from '@editora/react-native-forms';
import { answersHtml } from '@editora/react-native-forms/results';

export async function sharePdf(form: FormDefinition, answers: Answers) {
  const html = answersHtml(form, answers, {
    locale: 'en-GB',
    about: [['Sent', '29 December 2026'], ['By', 'Ana Lopez']],
    signature: (drawing) => toSvg(drawing, { trim: true }),
  });
  await shareDocument(await exportPdf(html, { fileName: 'inspection', loadImage, pageNumbers: true }));
}
```

- Without `signature`, a drawn signature is only the word "Signed". A typed name is always written.
- Photos go in at their full size. For a smaller file, let `photo` give the address of a smaller copy.
- `notes: true` also writes the notes and pictures of the form, for instance the terms somebody has signed.
- `title`, `labels`, `calendar`, `onlyAnswered` and `rightToLeft` change what is written. Put your own HTML in front of it for a letterhead.
- The fonts of a PDF hold Western letters only. For other languages, see "Other scripts in a PDF" of the documents package.
- `readAnswers` gives the same as a list of labels and texts, to build a page of your own.

It works on a server too, with [@editora/pdf](../content-tools/pdf.md). There, decide which photos may be loaded, as answers can hold any address:

```ts
import { writePdf } from '@editora/pdf';
import { read } from '@editora/rich-text-convert';
import type { Answers, FormDefinition } from '@editora/react-native-forms/engine';
import { answersHtml } from '@editora/react-native-forms/results';

export const pdfOf = (form: FormDefinition, answers: Answers) =>
  writePdf(read(answersHtml(form, answers, { photo: ({ uri }) => (uri.startsWith('https://files.example.com/') ? uri : null) }), 'html'), { pageNumbers: true });
```

### Many answers as CSV, Excel or a data grid

`answersTable` makes a column of each question. [@editora/react-native-data-grid](./data-grid.md) shows them, and writes the files, also on a server:

```tsx
import { DataGrid } from '@editora/react-native-data-grid';
import { excelFile } from '@editora/react-native-data-grid/excel';
import { shareFile } from '@editora/react-native-data-grid/expo-files';
import type { Answers, FormDefinition } from '@editora/react-native-forms';
import { answersTable } from '@editora/react-native-forms/results';

interface Order { id: string; sentBy: string; answers: Answers }

const tableOf = (form: FormDefinition, orders: Order[]) => {
  const { columns, lists } = answersTable(form, orders, { answers: (order) => order.answers });
  // Your own columns go beside those of the form.
  return { rows: orders, columns: [{ id: 'sentBy', title: 'Sent by' }, ...columns], lists };
};

export const Orders = ({ form, orders }: { form: FormDefinition; orders: Order[] }) => {
  const { rows, columns } = tableOf(form, orders);
  return <DataGrid rows={rows} columns={columns} rowKey={(order) => order.id} />;
};

export async function shareExcel(form: FormDefinition, orders: Order[]) {
  const { rows, columns, lists } = tableOf(form, orders);
  // The parts of all orders are a sheet of their own.
  await shareFile(await excelFile({ rows, columns }, { name: 'orders', details: { ...lists.parts, sheet: 'Parts' } }));
}
```

- `csvFile` from `@editora/react-native-data-grid/csv` is used in the same way. With `details` it has the rows of that list instead.
- A list is a column with the number of its rows, and a table in `lists`, by its name. One inside another one is called `rooms.defects`. A file takes one of them.
- `splitChoices: true` gives each option of a `choices` field a column with yes or no, to count them.
- Photos and files are written as their web address, or as their name while they only lie on a phone. `file` changes that.
- When your form has several versions, give all of them, the newest first: `answersTable([now, before], orders)`.
- For labels of `optionsFrom`, pass the options: `options: { city: [{ value: 'ber', label: 'Berlin' }] }`. `answersHtml` and `<FormAnswers />` take them too; `<FormAnswers />` loads the missing ones like a form does.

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

The handle also has `submit()`, `focus(name)`, `engine`, and `addFiles(name, files)` for photos from elsewhere, such as some that were shared with your app.

### Options from a server

Instead of `options`, a `choice` or `choices` can have `optionsFrom`:

```ts
import type { FormDefinition } from '@editora/react-native-forms';

export const address: FormDefinition = {
  pages: [{
    fields: [
      { name: 'country', type: 'choice', label: 'Country', options: [{ value: 'de', label: 'Germany' }, { value: 'fr', label: 'France' }] },
      { name: 'city', type: 'choice', label: 'City', optionsFrom: { url: 'https://example.com/cities?country={country}', path: 'data.cities', value: 'id', label: 'name' } },
    ],
  }],
};
```

- `{country}` is the answer of that field. Until there is one, the form asks for it. When it changes, a city that was chosen is removed
- `path` is where the list is in the reply. `value` and `label` are the names in each entry. Without them, they are `value` and `label`, or the entries are plain texts or numbers
- Names of fields can't stand in the server's name, so an answer never decides which server is asked. **An answer in the address does leave the phone** before the form is sent
- While options load the field says so, and offers another try if that fails

The form asks with `fetch`, without cookies, and gives up after 20 seconds. For a login, a cache or a list that is in your app, load them yourself:

```tsx
import { Form, type FormDefinition, type LoadOptions } from '@editora/react-native-forms';

export function WithLogin({ form, token }: { form: FormDefinition; token: string }) {
  const loadOptions: LoadOptions = async ({ url }) => {
    // The form can come from elsewhere: give the token only to your own server.
    if (!url.startsWith('https://example.com/')) throw new Error('Another server');
    const reply = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!reply.ok) throw new Error(String(reply.status));
    return reply.json();
  };
  return <Form form={form} loadOptions={loadOptions} />;
}
```

## Several languages

Every text of a form can be written in several languages:

```ts
import type { FormDefinition } from '@editora/react-native-forms';

export const greeting: FormDefinition = {
  language: 'en',
  title: { en: 'Vehicle return', de: 'Fahrzeugrückgabe' },
  pages: [{ fields: [{ name: 'plate', type: 'text', label: { en: 'Number plate', de: 'Kennzeichen' } }] }],
};
```

The form uses `locale`, or the language of the phone. `de-CH` finds `de` too. A text that is missing there is shown in the form's own `language`. The words of the form itself, such as "Next", come from [`labels`](#your-own-fields-and-looks). `inLanguage(form, 'de')` gives the form in one language, with plain texts.

## Forms made with SurveyJS

`readSurvey` makes a form out of the JSON of SurveyJS:

```tsx
import { useMemo } from 'react';
import { Form } from '@editora/react-native-forms';
import { readSurvey } from '@editora/react-native-forms/surveyjs';

export function Survey({ json, send }: { json: object; send: (data: object) => Promise<void> }) {
  const { form, problems, toSurvey } = useMemo(() => readSurvey(json), [json]);
  if (__DEV__) for (const { lost, at, message } of problems) console.log(lost, at, message);
  return <Form form={form} onSubmit={(answers) => send(toSurvey(answers))} />;
}
```

**Read `problems` before you use a form.** It lists everything that is different, with its place. `lost` says how much it matters: a whole `question` is missing, a `rule` is not applied, so that something is shown or accepted that SurveyJS would not, or a `detail` such as a width is gone.

`toSurvey` gives the answers the names and the shape SurveyJS has, for the server you already have. `fromSurvey` turns saved answers into answers of the form. It works on your server too, where `checkAnswers(form, fromSurvey(data))` checks what `toSurvey` made.

| SurveyJS | Here |
| --- | --- |
| Text, comment, yes/no, radio buttons, check boxes, menus, rating | The same |
| Picture choice | The options without their pictures |
| Multiple texts, matrix with fixed rows | A field for each answer |
| Dynamic panel, dynamic matrix | A list |
| File, signature | `photo` or `file`, and `signature`, whose answer is a drawing and not a picture |
| Expression, calculated values | `result`, for numbers |
| HTML, image, panel titles | Notes and pictures. HTML becomes plain text |
| `visibleIf`, `enableIf`, `requiredIf`, of panels and pages too | Conditions |
| `choicesByUrl`, languages, "Other", "None", comments | The same |

Not taken over: ranking and questions of your own, patterns (`regex`), triggers, calculations with texts or dates, functions of your own, and themes. Conditions only see answers that are shown, while SurveyJS also counts hidden ones until the form is sent.

SurveyJS is a trademark of its owner. This package is not connected with it, and contains none of its code.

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

## What was tested

Checked in the iPhone simulator and an Android emulator, not yet on real phones.
