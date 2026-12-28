# Findings

What building this app showed about the packages: mistakes, and what was harder than it should be. Tried on the iPhone Air simulator (iOS 26.5) and an Android 12 emulator (Pixel 6 Pro), in Expo Go. Not yet on a real phone or a tablet.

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

## Open

| Package | What is not good yet | How bad |
|---|---|---|
| all | The mode is `mode` in some packages and `colorScheme` in others, and the workflow has none. The helper hides it, the types do not | low |
| workflow | `theme` must have every color: there is no way to change only one | low |
| workflow, ai-review, react-native (bars) | They take no font | middle |
| ai-review, document-preview, workflow | Each wants `insets`; the composer has `bottomInset` instead | low |
| ai-review | A checklist is shown with bullets, without its ticks | middle |
| ai-review | An answer in place of the text cannot be undone in the editor, and is refused in a shared document | middle |
| react-native | `code` in light mode is red on gray, with a contrast of about 4.1 instead of 4.5, and looks different in the viewer | middle |
| charts | With a yellow app the marks are brown on white, as yellow could not be seen | low |
| ui | `Switch` has `checked` and `onChange`, where that of React Native has `value` and `onValueChange` | low |
| ui | A `ListItem` in a `Card` is indented twice, as both have padding | low |
| ui | No search field, tabs, empty state, slider or section that opens | low |
| document-preview | No Excel files, though the data grid can read them | low |

## How each package was to use

| Package | Lines for the sample | Looked up |
|---|---|---|
| ui | 8 | The props of `Switch` |
| icons | 4 | |
| react-native | 6 | The HTML of mentions and checklists |
| viewer | 1 | |
| markdown | 1 | |
| composer | 1 | |
| drafts | 7 | What `useDraft` returns |
| charts | 1 | |
| sortable | 11 | `SortableScrollView` |
| data-grid | 9 | `onChange` for editing |
| signature | 2 | |
| document-preview | 10 | That it wants a screen of its own |
| documents | 5 | That `exportMarkdown` gives a file and `toMarkdown` the text |
| ai-review | 14 | The shape of an `AIProvider` |
| workflow | 11 | `x` and `y` beside `id`, and `from` and `to` of a line |
