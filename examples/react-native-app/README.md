# Sitebook

An app for people who service heating, water and alarms, made with 15 React Native packages of Editora. It is an example to read and to copy from, and the app the packages are tried in.

It runs in Expo Go, with sample data. There is no server and no account: what you change stays on the phone.

<img src="https://editorakit.dev/react-native/example/sitebook.gif" width="480" alt="The app on an iPhone and an Android phone: the jobs of a day, a report, corrections by AI, a signature, a PDF, a chat, a plan, a table and a workflow">

**Only want to look?** [Download it for Android](https://editorakit.dev/react-native/example-app/), or see what is in it there.

## Run it

You need Node 22.13 or later, and Expo Go for SDK 58 on a phone or simulator.

```sh
npm install
npm start
```

`RTL=1 npm start` shows it from right to left, as in Arabic and Hebrew. Start the app a second time, as the phone remembers the direction for the next start.

The app uses parts of the packages, such as `useEditoraProps` and `editor.replaceHTML`, which come with the release after 28 December 2026. Until then, link the packages of this repository, as told below.

## Where each package is used

| Package | In the app |
|---|---|
| [`react-native`](../../packages/react-native) | Writing a report, with photos and mentions |
| [`react-native-viewer`](../../packages/react-native-viewer) | Reading it before signing |
| [`react-native-ai-review`](../../packages/react-native-ai-review) | Correcting it with AI, change by change |
| [`react-native-drafts`](../../packages/react-native-drafts) | Keeping what was typed, and sending when there is a connection |
| [`react-native-signature`](../../packages/react-native-signature) | The signature of the customer |
| [`react-native-documents`](../../packages/react-native-documents) | The report as PDF or Word |
| [`react-native-document-preview`](../../packages/react-native-document-preview) | The files of a job: PDF, Markdown and tables |
| [`react-native-composer`](../../packages/react-native-composer) | The message box of the chat and of the assistant |
| [`react-native-markdown`](../../packages/react-native-markdown) | The answers of the assistant |
| [`react-native-sortable`](../../packages/react-native-sortable) | The plan of the office, as a board |
| [`react-native-data-grid`](../../packages/react-native-data-grid) | Parts and hours, with Excel files |
| [`react-native-workflow`](../../packages/react-native-workflow) | What happens after a report was sent |
| [`react-native-charts`](../../packages/react-native-charts) | The hours of a week |
| [`react-native-ui`](../../packages/react-native-ui), [`react-native-icons`](../../packages/react-native-icons) | Every screen |

## What is where

| | |
|---|---|
| `src/app/_layout.tsx` | One theme for everything: `UIProvider`, the navigation, icons and charts |
| `src/app/(tabs)/` | Today, Jobs, Assistant, Office and Settings |
| `src/app/job/[id]/report.tsx` | Writing: drafts, photos, mentions, correcting with AI |
| `src/app/job/[id]/sign.tsx` | Reading, signing, PDF and Word, and sending |
| `src/app/job/[id]/chat.tsx` | A chat with photos and files, which waits for a connection |
| `src/app/office/` | The plan as a board, parts and hours as tables with Excel, and what happens after a report |
| `src/data/outbox.ts` | What is sent when there is a connection, also after the app was closed |
| `src/wide.tsx` | Two columns on a tablet |
| `src/app/looks.tsx` | Every package once. A color chosen at the top shows in all of them |
| `src/data/` | The samples and what was changed, kept with `expo-sqlite/kv-store` |

## What is only a sample

Nothing leaves the phone. Where your app would call a server, this one waits a moment and says "Sample":

| | In your app |
|---|---|
| `src/data/ai.ts` | `createServerProvider({ url })` of `@editora/react-native-ai-review`. The key of the AI service stays on your server |
| `src/data/assistant.ts` | The stream of your AI service |
| `src/data/outbox.ts` | `fetch` with the file and the `id` of the job |
| `src/data/approval.ts` | What each step does: a mail, a task |

## One look for all packages

The color and dark mode are given once, to `UIProvider`. `useEditoraProps()` turns that theme into the props of each other package:

```tsx
const looks = useEditoraProps();

<Composer {...looks.composer} onSend={send} />
<DataGrid {...looks.dataGrid} columns={columns} rows={rows} />
```

`Appearance.setColorScheme` is called with the same mode, so that the keyboard, questions and the status bar follow.

## Make an Android build

An app that starts without Expo Go. You need JDK 17 and the Android SDK, with `ANDROID_HOME` set.

```sh
npx expo prebuild --platform android
cd android
./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

After a change in a linked package (see below), add `:app:createBundleReleaseJsAndAssets --rerun` before `:app:assembleRelease`: Gradle does not notice it and would build with the old code.

The file is `android/app/build/outputs/apk/release/app-release.apk`. The `android` folder is made from `app.json` and is not kept in Git.

It is signed with the test key that comes with Expo, which everybody has. That is fine to try the app. For an app of your own, [make a key and keep it secret](https://docs.expo.dev/app-signing/local-credentials/), or let EAS Build do it.

## Start your own app from it

Copy the folder out of this repository, and remove what you do not need: each screen stands for itself, and `src/app/looks.tsx` shows each package in a few lines. Then:

- Change `name`, `slug`, `scheme`, and the ids of iOS and Android in `app.json`, and the pictures in `assets`
- Take out `scripts/link.mjs`, `tsconfig.linked.json`, and the part of `metro.config.js` for linked packages
- Put your server where the table above says "Sample"

## With the packages of this repository

For work on the packages themselves. In the folder of the repository, install and build them, then link them here:

```sh
npm run build -w @editora/react-native-ui   # and the others the app uses
cd examples/react-native-app
npm run link
npm start -- --clear
```

`npm install` goes back to the packages from npm. While linked, use `npm run typecheck:linked`.

[FINDINGS.md](./FINDINGS.md) says what this app brought to light about the packages.
