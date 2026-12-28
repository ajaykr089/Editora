# Sitebook

An app for people who service heating, water and alarms at their customers', made with 15 React Native packages of Editora. It is an example to read and to copy from, and the app the packages are tried in.

It runs in Expo Go, with sample data. There is no server and no account: what you change stays on the phone.

## Run it

You need Node 22.13 or later, and Expo Go for SDK 58 on a phone or simulator.

```sh
npm install
npm start
```

`RTL=1 npm start` shows it from right to left, as in Arabic and Hebrew. Start the app a second time, as the phone remembers the direction for the next start.

The app uses parts of the packages, such as `useEditoraProps` and `editor.replaceHTML`, which come with the release after 28 December 2026. Until then, link the packages of this repository, as told below.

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
