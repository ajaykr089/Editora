# Sitebook

An app for people who service heating, water and alarms at their customers', made with all 15 React Native packages of Editora. It is an example to read and to copy from, and the app the packages are tried in.

It runs in Expo Go, with sample data. There is no server and no account: what you change stays on the phone.

## Run it

You need Node 22.13 or later, and Expo Go for SDK 58 on a phone or simulator.

```sh
npm install
npm start
```

`RTL=1 npm start` shows it from right to left, as in Arabic and Hebrew. Start the app a second time, as the phone remembers the direction for the next start.

The app uses `useEditoraProps`, which comes with the release after 28 December 2026. Until then, link the packages of this repository, as told below.

## What is where

| | |
|---|---|
| `src/app/_layout.tsx` | One theme for everything: `UIProvider`, the navigation, icons and charts |
| `src/app/(tabs)/` | Today, Jobs and Settings, with dark mode and the color of the app |
| `src/app/looks.tsx` | Every package once. A color chosen at the top shows in all of them |
| `src/data/` | The sample jobs and the settings, kept with `expo-sqlite/kv-store` |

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
npm run build -w @editora/react-native-ui   # and the others you change
cd examples/react-native-app
npm run link
npm start -- --clear
```

`npm install` goes back to the packages from npm. While linked, use `npm run typecheck:linked`.

[FINDINGS.md](./FINDINGS.md) says what this app brought to light about the packages.
