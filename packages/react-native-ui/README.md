# @editora/react-native-ui

A small UI kit for React Native and Expo: the parts most screens need, with one theme.

<p align="center">
  <img src="https://docs.editorakit.dev/img/react-native/ui.gif" width="640" alt="Booking a room on an iPhone and an Android phone: a text field, a list to choose from, a calendar, a checkbox and a switch">
</p>

- 24 components and toasts, about 20 KB compressed, and nothing to install besides React Native
- Light and dark, following the phone
- Give it your brand color: text on it, tints and borders are worked out so that they can be read
- Labels, roles and states for VoiceOver and TalkBack, large touch areas, and less motion when the phone asks for it
- Right-to-left layout, and every word can be translated

Names, variants and tones follow [`@editora/ui-react`](../ui-react/README.md), the kit for the web. The components are made for phones: a select opens a sheet, and so do a menu and a calendar.

## Install

```bash
npm install @editora/react-native-ui
```

It needs React 18 or later and React Native 0.76 or later.

## Use

```tsx
import { useState } from 'react';
import { View } from 'react-native';
import { Button, TextField, UIProvider, useToast } from '@editora/react-native-ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context'; // Expo's template has it

export default function App() {
  return (
    <UIProvider theme={{ colors: { primary: '#7c3aed' } }} insets={useSafeAreaInsets()}>
      <Profile />
    </UIProvider>
  );
}

function Profile() {
  const [name, setName] = useState('');
  const toast = useToast();
  return (
    <View style={{ padding: 16, gap: 16 }}>
      <TextField label="Name" value={name} onChangeText={setName} error={name ? undefined : 'Enter your name'} />
      <Button onPress={() => toast.show({ message: 'Saved', tone: 'success' })}>Save</Button>
    </View>
  );
}
```

`useSafeAreaInsets()` needs a `<SafeAreaProvider>` above it; Expo Router has one. You can leave `insets` out: usual values for iOS and Android are taken then.

## Theme

```tsx
<UIProvider
  mode="system"
  theme={{ colors: { primary: '#7c3aed' }, radius: 12, fonts: { regular: 'Inter_400Regular', medium: 'Inter_500Medium', bold: 'Inter_700Bold' } }}
  darkTheme={{ colors: { primary: '#c4b5fd' } }}
>
```

| Prop | Default | |
|---|---|---|
| `mode` | `'system'` | `'light'`, `'dark'` or `'system'` |
| `theme` | | `colors`, `radius` and `fonts` |
| `darkTheme` | | What is different in dark mode, on top of `theme` |
| `labels` | English | `close`, `search`, `noResults`, `show`, `hide`, `loading`, `required`, `done`, `clear`, `previousMonth`, `nextMonth`, `chooseYear`, `hour`, `minute` |
| `locale` | the phone's | For dates and times, such as `'de-AT'` |
| `weekStartsOn` | by region | `0` is Sunday, `1` Monday, `6` Saturday |
| `calendar` | `'gregory'` | The calendar people see, such as `'persian'` |
| `clock24` | by locale | `true` writes times with 24 hours, `false` with 12 |
| `insets` | usual values | `{ top, bottom }` |
| `toastPosition` | `'bottom'` | or `'top'` |

Colors to choose: `background`, `surface`, `raised`, `text`, `mutedText`, `border`, `primary`, `success`, `warning`, `danger`, `info`. Write them as `#rrggbb` or `rgb(r, g, b)`; names such as `tomato` and `PlatformColor` are refused, because they cannot be mixed.

`useTheme()` returns the theme for your own components: `theme.colors`, `theme.tones.primary.solid`, `.onSolid`, `.soft`, `.text`, `theme.radius`. Tone texts have a contrast of at least 4.5:1 on every surface. If you choose `text`, `mutedText` or `border` yourself, check those: they are used as they are.

Components also work without a provider, in the default colors. Only `useToast` needs one.

## Components

Tones: `neutral`, `primary`, `success`, `warning`, `danger`, `info`.

| Component | Main props |
|---|---|
| `Text` | `size` (`xs` to `lg`), `weight`, `tone` (also `muted`) |
| `Heading` | `level` 1 to 4 |
| `Button` | `variant` (`solid`, `soft`, `outline`, `ghost`), `tone`, `size`, `icon`, `trailingIcon`, `loading`, `disabled` |
| `IconButton` | `icon`, `label` (for screen readers), and those of `Button` |
| `TextField` | `label`, `description`, `error`, `required`, `disabled`, `icon`, `trailing`, and all props of `TextInput`. `secureTextEntry` adds a button to show the password. `variant`, `shape` and `floatingLabel`: see [Field looks](#field-looks) |
| `Checkbox`, `Switch` | `label`, `description`, `checked`, `onChange`; `indeterminate` for a checkbox |
| `RadioGroup` | `label`, `options`, `value`, `onChange`, `error` |
| `SegmentedControl` | `options`, `value`, `onChange`, `label` |
| `Select` | `label`, `options`, `value`, `onChange`, `multiple`, `placeholder`, `searchable`, `error`, and the [field looks](#field-looks) |
| `DatePicker` | `label`, `value`, `onChange`, `min`, `max`, `isDisabled`, `clearable`, `format`, `placeholder`, `error`, and the [field looks](#field-looks) |
| `TimePicker` | `label`, `value`, `onChange`, `min`, `max`, `step`, `clearable`, `placeholder`, `error`, and the [field looks](#field-looks) |
| `Calendar` | `value`, `onChange`, `min`, `max`, `isDisabled`: the month by itself, for your own screen |
| `Badge` | `tone`, `variant` |
| `Avatar` | `name`, `src`, `size`. Shows initials without a picture |
| `Card` | `onPress` and `label` make it a button |
| `ListItem` | `title`, `description`, `leading`, `trailing`, `onPress`, `tone` |
| `Separator` | |
| `Alert` | `title`, `tone`, `icon`, `actions`, `onClose` |
| `Progress` | `value` from 0 to 1, `label` |
| `Skeleton` | `width`, `height`, `radius` |
| `Dialog` | `visible`, `onClose`, `title`, `actions`, `dismissable` |
| `Sheet` | `visible`, `onClose`, `title`, `scroll`, `dismissable` |
| `Menu` | `visible`, `onClose`, `title`, `items` |
| `useToast()` | `show({ message, title, tone, duration, action })`, `dismiss(id)` |
| `useToastOffset(space)` | Keeps toasts above a bar at the bottom |

### Field looks

`TextField`, `Select`, `DatePicker` and `TimePicker` share their looks, under the names the web kit uses:

```tsx
<TextField label="Name" variant="filled" />
<Select label="Role" variant="filled" options={roles} value={role} onChange={setRole} />
<TextField label="Search" shape="pill" />
<TextField label="Name" variant="outlined" floatingLabel />
```

| Prop | |
|---|---|
| `variant` | `outlined` (the default), `filled`, `underlined` or `soft` |
| `shape` | `pill` for round ends |
| `floatingLabel` | The label rests in the field and moves out of the way on focus or with a value: into the border of `outlined`, to the top of the others. `filled` then gets a line along the bottom |

### Icons

`icon`, `trailingIcon` and `leading` take a component, which gets the fitting `color` and `size`. Icons of [`@editora/react-native-icons`](https://www.npmjs.com/package/@editora/react-native-icons) fit as they are:

```tsx
<Button tone="danger" icon={TrashIcon} onPress={remove}>Delete</Button>
```

For a set with names, or to change something, pass a function:

```tsx
<Button icon={({ color, size }) => <Ionicons name="trash" color={color} size={size} />} onPress={remove}>Delete</Button>
```

### Dialogs, sheets and menus

Your state opens and closes them, and `onClose` is called when the person wants to leave: by pressing beside it, dragging a sheet down, or going back.

```tsx
<Menu
  visible={open}
  onClose={() => setOpen(false)}
  items={[
    { label: 'Rename', onPress: rename },
    { label: 'Delete', tone: 'danger', onPress: () => setAsking(true) },
  ]}
/>
<Dialog
  visible={asking}
  onClose={() => setAsking(false)}
  title="Delete this note?"
  actions={[
    { label: 'Cancel', onPress: () => setAsking(false) },
    { label: 'Delete', tone: 'danger', onPress: remove },
  ]}
>
  It cannot be undone.
</Dialog>
```

A menu runs the action when the menu is gone, so it can open a dialog. After a `Sheet` or `Dialog` of your own, use `onClosed` for that: iOS does not open a window on top of one that is still closing.

For a `FlatList` in a sheet, set `scroll={false}`.

### Several values

```tsx
<Select multiple label="Tags" options={options} value={tags} onChange={setTags} />
```

`value` is a list then, and `onChange` gets the whole list, in the order of the options. The sheet stays open until the person presses Done.

### Dates and times

```tsx
<DatePicker label="Birthday" value={birthday} onChange={setBirthday} max="2026-12-31" />
<TimePicker label="Start" value={start} onChange={setStart} step={15} />
```

A date is text such as `'2026-12-25'` and a time `'14:30'`, as in the kit for the web. They have no time zone, so a birthday stays on its day everywhere. For a moment in time, make a `Date` of both: ``new Date(`${date}T${time}`)``.

#### The phone's calendar and clock

Without more, dates are Gregorian and times are written as is usual for the locale. React Native itself does not tell JavaScript what the person chose in the settings of the phone, but [`expo-localization`](https://docs.expo.dev/versions/latest/sdk/localization/) does, and the provider takes it as it is:

```tsx
import { useCalendars } from 'expo-localization';

const [phone] = useCalendars();
<UIProvider calendar={phone.calendar} clock24={phone.uses24hourClock}>
```

`calendar` is `gregory`, `buddhist`, `chinese`, `coptic`, `ethiopic`, `hebrew`, `indian`, `islamic`, `islamic-civil`, `islamic-tbla`, `islamic-umalqura`, `japanese`, `persian` or `roc`. Any other name means Gregorian. It changes what people see and choose from. Your values stay `'2026-12-25'`.

### Toasts

Toasts are drawn over dialogs, sheets and menus too. In a `Modal` of your own, put a `<ToastViewport />` at the end.

A toast at the bottom covers what is there. In a screen with a toolbar or tabs, call `useToastOffset(56)` with the height of the bar, without the home indicator. It holds while that component is there; `undefined` asks for no room, for a screen that stays mounted behind another one.

### Navigation

This package has no navigation: screens, headers and tab bars belong to Expo Router or React Navigation. `toNavigationTheme` gives them the same colors and fonts:

```tsx
import { ThemeProvider } from '@react-navigation/native';

const theme = useTheme();
<ThemeProvider value={toNavigationTheme(theme)}>
```

### With the other Editora packages

`useEditoraProps()` gives your colors, dark mode, corners and fonts to the other packages. Spread what a component needs:

```tsx
import { useEditoraProps } from '@editora/react-native-ui';
import { useEditora, EditoraToolbar, EditoraView } from '@editora/react-native';
import { Composer } from '@editora/react-native-composer';

const looks = useEditoraProps();
const editor = useEditora({ ...looks.editor, initialHTML });

<EditoraView editor={editor} />
<EditoraToolbar editor={editor} />
<Composer {...looks.composer} onSend={send} />
```

| Name | For |
|---|---|
| `editor` | the options of `useEditora`. The bars follow |
| `viewer`, `markdown` | `EditoraContent`, `EditoraContentList`, `Markdown`, `MarkdownList` |
| `composer` | `Composer` |
| `aiReview` | `AIReviewPanel` |
| `charts` | `ChartProvider`, or one chart. The background is that of a `Card`; elsewhere, give the chart its own |
| `dataGrid` | `DataGrid` |
| `documentPreview` | `DocumentPreview` |
| `signature` | `SignaturePad`, `SignatureField`, `Signature` |
| `workflow` | every component of the workflow package |
| `icons` | `IconProvider` |

`toEditoraProps(theme)` does the same for a theme from `createTheme`. The UI kit does not load the other packages, and they work without it.

## Examples

### Root layout with Expo Router

```tsx
import { Stack } from 'expo-router';
import { useCalendars } from 'expo-localization';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { UIProvider } from '@editora/react-native-ui';

export default function RootLayout() {
  const [phone] = useCalendars();
  return (
    <UIProvider theme={{ colors: { primary: '#7c3aed' } }} insets={useSafeAreaInsets()} calendar={phone.calendar} clock24={phone.uses24hourClock}>
      <Stack />
    </UIProvider>
  );
}
```

### Sign in

The errors show after the first try, and the keyboard's button goes on to the next field:

```tsx
import { useRef, useState } from 'react';
import { View, type TextInput } from 'react-native';
import { Alert, Button, Heading, TextField } from '@editora/react-native-ui';

export function SignIn({ signIn }: { signIn: (email: string, password: string) => Promise<void> }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const next = useRef<TextInput>(null);

  const emailError = /^\S+@\S+\.\S+$/.test(email) ? undefined : 'Enter your email address';
  const passwordError = password ? undefined : 'Enter your password';

  const submit = async () => {
    setTried(true);
    if (emailError || passwordError) return;
    setBusy(true);
    setFailed(false);
    try {
      await signIn(email, password);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ padding: 16, gap: 16 }}>
      <Heading level={1}>Welcome back</Heading>
      {failed ? <Alert tone="danger" title="Email or password is wrong" /> : null}
      <TextField
        label="Email" value={email} onChangeText={setEmail} error={tried ? emailError : undefined}
        keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="username"
        returnKeyType="next" onSubmitEditing={() => next.current?.focus()}
      />
      <TextField
        ref={next} label="Password" value={password} onChangeText={setPassword} error={tried ? passwordError : undefined}
        secureTextEntry autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={submit}
      />
      <Button loading={busy} onPress={submit}>Sign in</Button>
    </View>
  );
}
```

### Settings with a dark mode switch

```tsx
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Card, SegmentedControl, Switch, UIProvider, useTheme } from '@editora/react-native-ui';

type Mode = 'system' | 'light' | 'dark';
const MODES = [{ value: 'system', label: 'Phone' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }] as const;

function Settings({ mode, setMode }: { mode: Mode; setMode: (mode: Mode) => void }) {
  const { colors } = useTheme();
  const [push, setPush] = useState(true);
  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, gap: 16 }}>
      <SegmentedControl label="Look" options={MODES} value={mode} onChange={setMode} />
      <Card>
        <Switch label="Notifications" description="When someone answers you" checked={push} onChange={setPush} />
      </Card>
    </ScrollView>
  );
}

export default function App() {
  const [mode, setMode] = useState<Mode>('system'); // keep it in your storage
  return <UIProvider mode={mode}><Settings mode={mode} setMode={setMode} /></UIProvider>;
}
```

### Delete, with a way back

```tsx
import { useState } from 'react';
import { View } from 'react-native';
import { ListItem, useToast } from '@editora/react-native-ui';

type Note = { id: string; title: string };

export function Notes({ initial }: { initial: Note[] }) {
  const [notes, setNotes] = useState(initial);
  const toast = useToast();

  const remove = (note: Note) => {
    const before = notes;
    setNotes(notes.filter(({ id }) => id !== note.id));
    toast.show({ message: `“${note.title}” deleted`, action: { label: 'Undo', onPress: () => setNotes(before) } });
  };

  return <View>{notes.map((note) => <ListItem key={note.id} title={note.title} onPress={() => remove(note)} />)}</View>;
}
```

### A booking form

```tsx
import { useState } from 'react';
import { View } from 'react-native';
import { Button, DatePicker, Select, TimePicker } from '@editora/react-native-ui';

const ROOMS = [
  { value: 'small', label: 'Small room', description: 'Up to 4 people' },
  { value: 'large', label: 'Large room', description: 'Up to 12 people' },
];

type Booking = { room: string; from: Date };

export function BookingForm({ today, onBook }: { today: string; onBook: (booking: Booking) => void }) {
  const [room, setRoom] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>('09:00');
  return (
    <View style={{ padding: 16, gap: 16 }}>
      <Select label="Room" placeholder="Choose a room" options={ROOMS} value={room} onChange={setRoom} />
      <DatePicker label="Day" value={day} onChange={setDay} min={today} isDisabled={(date) => new Date(`${date}T12:00`).getDay() === 0} />
      <TimePicker label="Start" value={time} onChange={setTime} min="08:00" max="18:00" step={15} />
      <Button disabled={!room || !day || !time} onPress={() => { if (room && day && time) onBook({ room, from: new Date(`${day}T${time}`) }); }}>Book</Button>
    </View>
  );
}
```

### Your own component in the same colors

```tsx
import { View } from 'react-native';
import { Text, useTheme, type Tone } from '@editora/react-native-ui';

export function Stat({ label, value, tone = 'primary' }: { label: string; value: string; tone?: Tone }) {
  const { tones, radius } = useTheme();
  return (
    <View style={{ backgroundColor: tones[tone].soft, borderRadius: radius, padding: 16 }}>
      <Text size="sm" tone={tone}>{label}</Text>
      <Text size="lg" weight="bold" tone={tone}>{value}</Text>
    </View>
  );
}
```

## Goes well with

- [`@editora/react-native-icons`](https://www.npmjs.com/package/@editora/react-native-icons): 504 icons
- [`@editora/react-native-viewer`](https://www.npmjs.com/package/@editora/react-native-viewer): shows what the editor saved, as native text
- [`@editora/react-native-documents`](https://www.npmjs.com/package/@editora/react-native-documents): Word, PDF and Markdown files, made and read on the phone
- [`@editora/react-native-ai-review`](https://www.npmjs.com/package/@editora/react-native-ai-review): AI edits people accept or reject one by one

Each works by itself. None of them needs the others.

## License

MIT
