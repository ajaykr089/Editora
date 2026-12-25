# @editora/react-native-ui

A small UI kit for React Native and Expo: the parts most screens need, with one theme.

- 21 components and toasts, about 12 KB compressed, and nothing to install besides React Native
- Light and dark, following the phone
- Give it your brand color: text on it, tints and borders are worked out so that they can be read
- Labels, roles and states for VoiceOver and TalkBack, large touch areas, and less motion when the phone asks for it
- Right-to-left layout, and every word can be translated

Names, variants and tones follow [`@editora/ui-react`](../ui-react/README.md), the kit for the web. The components are made for phones: a select opens a sheet, and so does a menu.

## Install

```bash
npm install @editora/react-native-ui
```

It needs React 18 or later and React Native 0.76 or later.

## Use

```tsx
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
| `labels` | English | `close`, `search`, `noResults`, `show`, `hide`, `loading`, `required` |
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
| `TextField` | `label`, `description`, `error`, `required`, `disabled`, `icon`, `trailing`, and all props of `TextInput`. `secureTextEntry` adds a button to show the password |
| `Checkbox`, `Switch` | `label`, `description`, `checked`, `onChange`; `indeterminate` for a checkbox |
| `RadioGroup` | `label`, `options`, `value`, `onChange`, `error` |
| `SegmentedControl` | `options`, `value`, `onChange`, `label` |
| `Select` | `label`, `options`, `value`, `onChange`, `placeholder`, `searchable`, `error` |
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

### Icons

`icon`, `trailingIcon` and `leading` take any component, or a function that gets the fitting color and size. With [`@editora/react-native-icons`](https://www.npmjs.com/package/@editora/react-native-icons) or any other set:

```tsx
<Button tone="danger" icon={(look) => <TrashIcon {...look} />} onPress={remove}>Delete</Button>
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

## Limits

- Toasts are drawn under open dialogs and sheets, because React Native puts those in a window of their own
- `Select` chooses one value
- There are no date pickers, tabs with pages, or navigation: use your navigation library and the pickers of the system

## License

MIT
