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

## Not the packages, but good to know

- iOS 26 lets a screen run on below its header. An editor, a chat or a board scrolls by itself and is hidden there. `src/SolidHeader.tsx` gives them a solid header.
- With packages from outside of the app folder, an `import()` fails while developing. `metro.config.js` turns that off.
- When the app is started by a link to a screen, there may be no screen to go back to.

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
