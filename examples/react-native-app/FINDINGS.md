# Findings

What building this app showed about the packages: mistakes, and what was harder than it should be. Tried on the iPhone Air and iPad Pro 11 simulators (iOS 26.5) and an Android 12 emulator (Pixel 6 Pro), in Expo Go. Not yet on a real phone or tablet.

How bad: **high** a person cannot do or see something, **middle** it looks or feels wrong, **low** the developer loses time.

## Fixed

| Package | What happened | How bad | Now |
|---|---|---|---|
| all | Every package has its own names for the same colors, so one look took about 60 lines | middle | `useEditoraProps()` in the UI kit gives the props for each |
| react-native | The color of the app did not reach the document: links, mentions and checkboxes stayed blue | middle | `colors` and `barColors` of `useEditora` |
| react-native | In dark mode, links had the color of the text | high | They have their own |
| react-native | In dark mode, `contentCSS` could not color paragraphs and lists | middle | It can |
| react-native | A screen reader did not say whether an item of a checklist was done | high | It says "Done" or "Not done" |
| react-native, ai-review, signature, data-grid, document-preview | Set to dark on a light phone, the keyboard and system questions stayed light | middle | They follow the mode that was set |
| charts | A chart with one series stayed blue whatever the color of the app | middle | It has the `primary` tone |
| ui | The white knob of a switch that starts on could not be seen on yellow (iOS 26) | high | It is dark there |
| ui | A `SegmentedControl` with five parts broke "Orange" in two (Android) | middle | A longer word gets more room |
| ui | The cards of a workflow had the color of the canvas in dark mode | low | The canvas is darker |
| sortable | In a plain `ScrollView`, the page scrolled along with a dragged item | low | A warning names `SortableScrollView` |
| data-grid | `editable` columns without `onChange` did nothing, and nothing said why | low | A warning says why |
| documents | A picture with see-through parts, such as a signature, was blank in the PDF, and nothing said so | high | It is there |
| signature | A field did not give a picture of a typed name, so a report could not show it | high | `toPng()` on the field and the pad |
| signature | On Android, the keyboard of another field came back after signing and covered the button below | middle | It stays away |
| ai-review, data-grid, signature | The cursor in text fields was the blue or green of the phone, not of the app | low | It has the color of the app |
| react-native, ai-review | Changes of the AI could not be undone with Undo, and were refused in a shared document | high | `editor.replaceHTML(html, { from })`: one step for Undo |
| ui | A toast covered the toolbar of the editor, or the tabs, for several seconds | middle | `useToastOffset(height)` |
| document-preview | The `Modal` of the README had an empty strip above the title bar on Android | low | The example is right |
| sortable | `SortableBoard` did not know the type of its items: every callback had to say it | low | It reads it from `columns` |
| workflow | "Run again" lost the values and the name of the run, so a mail would have gone to "undefined" | high | It has them, also after the app was closed |
| workflow, also on the web | A line was marked as taken when both of its ends ran, though the run went another way | middle | The runner says which lines it took |
| sortable, workflow, signature | On iOS 26 a drag to the right went back a page instead of moving the job or the canvas, and no guide said so | high | The guides give the option of the navigation that stops it |
| data-grid | On Android a cell could not be written in when the page has a `KeyboardAvoidingView`: the field closed at once and the text was lost | high | The rows keep a height while a cell is written in |
| data-grid | In such a page the row that was written in stayed hidden below, on both phones | high | The grid scrolls to it when the page gets smaller |
| react-native | One letter that is not ASCII in the editor's page made Hermes keep the whole page at two bytes per letter: 0.7 MB more in every app | middle | Only ASCII is left in it, and the build stops if not |
| react-native | In Arabic text the bullets were gone, and the boxes of a checklist and the bar of a quote stood at the wrong end | high | They follow the direction of the text, and a box is ticked where it is drawn |
| react-native | From right to left the first button of the toolbar left the screen with the keyboard, and the hint of an empty document stood on the left | middle | Both stay where a line begins |
| sortable | A screen reader read a card that is a button twice | middle | `useSortableActions()` gives the actions to the button, and the row is not read again |
| document-preview | The PDF viewer (2.6 MB) and what reads Word files were loaded with the app: 140 to 250 ms of each start on an emulator | middle | They are loaded with the first such file: about 15 ms are left |
| react-native | The editor's page was loaded with the app | low | It is loaded with the first editor |

## Open

| Package | What is not good yet | How bad |
|---|---|---|
| all | The mode is `mode` in some packages and `colorScheme` in others, and the workflow has none. The helper hides it, the types do not | low |
| workflow | `theme` must have every color: there is no way to change only one | low |
| workflow, ai-review, react-native (bars) | They take no font | middle |
| ai-review, document-preview, workflow | Each wants `insets`; the composer has `bottomInset` instead | low |
| ai-review | A checklist is shown with bullets, without its ticks | middle |
| react-native | `code` in light mode is red on gray, with a contrast of about 4.1 instead of 4.5, and looks different in the viewer | middle |
| charts | With a yellow app the marks are brown on white, as yellow could not be seen | low |
| ui | `Switch` has `checked` and `onChange`, where that of React Native has `value` and `onValueChange` | low |
| ui | A `ListItem` in a `Card` is indented twice, as both have padding | low |
| ui | No search field, tabs, empty state, slider or section that opens | low |
| workflow | The cursor in its text fields is not the color of the app | low |
| workflow | Of the answers to a waiting step, the first is the main button, also when its line is red ("Send back"). The tone of the line does not show | low |
| viewer | An item of a checklist that is done is struck through, with no way to turn it off. In a report for a customer that reads like "not done" | middle |
| react-native | It does not say when it has started: a button in the header that needs the text can be pressed too early, and `getHTML` then fails after some seconds | low |
| react-native, drafts | Photos are in the text of a report, so a draft with two of them is about 1 MB. A picture could stay a file until it is sent | middle |
| composer, ui | `icon` is an element (`<CameraIcon />`) in the composer and a component (`CameraIcon`) in the UI kit | low |
| ui | `Card` cannot say that it is the chosen one of a list | low |
| document-preview | No Excel files, though the data grid can read them | low |
| core | A paragraph joined to a heading with Backspace keeps its size and color as a `style` in the HTML (`font-size: 16px; color: rgb(51, 51, 51)`), on the web as well: small text in the heading, and a color that is wrong in the other mode | middle |
| react-native, viewer | A table in Arabic text still begins on the left | middle |
| documents | `expo` takes about 35 ms of each start on an emulator | low |
| documents | It doubled in size with version 0.2.1: formulas, AVIF pictures and fonts are loaded even if no document has them | middle |

## Not the packages, but good to know

- iOS 26 lets a screen run on below its header. An editor, a chat or a board scrolls by itself and is hidden there. `src/SolidHeader.tsx` gives them a solid header.
- With packages from outside of the app folder, an `import()` fails while developing. `metro.config.js` turns that off.
- When the app is started by a link to a screen, there is no screen to go back to, unless the layout names one: `unstable_settings = { anchor: "(tabs)" }`.
- A final bundle without `--source-maps` is 1 MB larger, as Hermes then keeps its debug details inside.
- A phone number or another code that is read from left to right needs `\u2066` before and `\u2069` after it in a page from right to left.
- npm adds the optional extras of `expo-router` in their newest versions (`react-native-reanimated`, `react-native-worklets`, `react-native-gesture-handler`). Those of today do not fit SDK 58, and an Android build stops with "Define WORKLETS_STABLE_API_TARGET". The app uses none of them, so `package.json` leaves them out of the build. If you want them, install them with `npx expo install` and take them out of that list.
- In Expo Go it cannot be seen that dark mode needs `expo-system-ui` in an app of its own.
- The C++ parts of an Android build keep the names of the folders they were built in, so with the name of the person's account. For a build that is given to others, add `cppFlags "-ffile-prefix-map=...=/src"` to `externalNativeBuild` of the app, or build it on a server.

## How each package was to use

| Package | Lines for the sample | Looked up |
|---|---|---|
| ui | 8 | The props of `Switch` |
| icons | 4 | |
| react-native | 6; 60 for the whole report screen | The HTML of mentions and checklists |
| viewer | 1 | |
| markdown | 1 | |
| composer | 1; 12 with files and mentions | |
| drafts | 7 | What `useDraft` returns |
| charts | 1 | |
| sortable | 11; 45 for the board | `SortableScrollView` |
| data-grid | 9; 90 for two tables with new rows and Excel | `onChange` for editing |
| signature | 2 | |
| document-preview | 10 | That it wants a screen of its own |
| documents | 5 | That `exportMarkdown` gives a file and `toMarkdown` the text |
| ai-review | 14 | The shape of an `AIProvider` |
| workflow | 11; 40 more to run it | `x` and `y` beside `id`, and `from` and `to` of a line |

## Size and speed

Measured on 2026-12-29 with all packages in one app, in its final form. Emulators and simulators run on a computer: the times say what is slow beside what, not how long a phone takes.

| What | Before | Now |
|---|---|---|
| Code of the app, for each platform | 8.6 MB | 7.9 MB |
| The same, compressed as it is downloaded | 3.26 MB | 3.21 MB |
| Loading the code at the start, iPhone simulator | | 0.9 to 1.1 s, of which all Editora packages 0.35 s |
| Loading the code at the start, Android 12 emulator without a graphics chip | 1.6 to 2 s | 0.8 to 1 s, once 1.5 s; the Editora packages 0.33 to 0.48 s |

With the PDF package of 29 December (formulas, AVIF pictures, fonts), which came in after this was measured, `documents` grew from 0.48 to 1.08 MB, and the code of the app to 8.6 MB again.

The largest part of the start is `expo-router`, with about 0.4 s. The largest parts of the size are the PDF viewer (2.6 MB, only if `document-preview` is used) and the editor's page (0.7 MB).

## Checked, and not checked

- Right to left: all 13 pages on Android, the main ones on the iPhone.
- Screen readers: the names, roles and states that the pages hand over, on Android and on the iPhone. **Nobody has listened to TalkBack or VoiceOver yet**: they do not run on the emulator and the simulator used.
- The Android build: on an emulator.
- Real phones: none yet.
