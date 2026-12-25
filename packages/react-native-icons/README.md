# @editora/react-native-icons

504 icons for React Native and Expo, drawn with [`react-native-svg`](https://github.com/software-mansion/react-native-svg). The same set as [`@editora/icons`](../icons/README.md) and [`@editora/react-icons`](../react-icons/README.md), so an app and its website can share icons and names.

- Import one icon at a time: three icons add about 7 KB to the bundle
- Outline for every icon, solid and duotone for some
- Lines keep their width at every size
- Arrows turn around in right-to-left apps
- Typed names, and a provider for app-wide defaults
- iOS, Android and web

## Install

With Expo:

```bash
npx expo install react-native-svg
npm install @editora/react-native-icons
```

Without Expo:

```bash
npm install react-native-svg @editora/react-native-icons
npx pod-install
```

It needs React 18 or later, React Native 0.76 or later and `react-native-svg` 15 or later.

## Use

```tsx
import { SearchIcon } from '@editora/react-native-icons/icons/search';
import { TrashIcon } from '@editora/react-native-icons/icons/trash';

<SearchIcon />
<TrashIcon size={20} color="crimson" />
```

You can also import from the package root:

```tsx
import { SearchIcon, TrashIcon } from '@editora/react-native-icons';
```

**Which import to choose.** Metro, React Native's bundler, does not remove unused exports. A root import puts all 504 icons in the bundle, about 380 KB of JavaScript before compression, although only the icons you use are loaded when the app starts. An import from `/icons/<name>` adds only that icon. Web bundlers such as Vite and webpack remove unused icons either way.

## Props

| Prop | Default | |
|---|---|---|
| `size` | `24` | Width and height |
| `color` | `'black'` | Any React Native color, `PlatformColor` included |
| `variant` | `'outline'` | `'outline'`, `'solid'` or `'duotone'`. An icon without that variant draws its outline |
| `secondaryColor` | `color` | The second color of a duotone icon |
| `strokeWidth` | `1.5` | Line width, the same at every `size` |
| `iconWeight` | `'regular'` | `'thin'` (1.25), `'regular'` (1.5) or `'bold'` (1.75). `strokeWidth` wins over it |
| `strokeLinecap`, `strokeLinejoin` | `'round'` | |
| `label` | | What a screen reader says |
| `rotate` | | Degrees, clockwise |
| `flip` | | `'horizontal'`, `'vertical'` or `'both'` |
| `rtl` | the app's direction | Whether icons that point somewhere are mirrored |

Everything else, such as `style`, `testID` and `ref`, goes to the `Svg`.

## Defaults for the whole app

An icon does not take the color of the text around it, as it does on the web. Set the color once with a provider, for dark mode too:

```tsx
import { useColorScheme } from 'react-native';
import { IconProvider } from '@editora/react-native-icons';

export function App() {
  const dark = useColorScheme() === 'dark';
  return (
    <IconProvider color={dark ? '#f4f4f5' : '#18181b'} size={22}>
      <Screens />
    </IconProvider>
  );
}
```

System colors work as well, but their names differ per platform, and React Native closes an Android app that asks for a name Android does not have:

```tsx
Platform.select({
  ios: PlatformColor('systemBlue'),
  android: PlatformColor('?attr/colorPrimary'),
});
```

A provider inside another one changes only what it sets. An icon's own props win over both.

`IconProvider`, `defineIcon` and `Icon` come from the root, so importing one of them puts every icon in the bundle too. To avoid that, import the provider from `@editora/react-native-icons/provider` and `defineIcon` from `@editora/react-native-icons/define`.

## Icon buttons

Put the icon in a `Pressable` and give the button the label. The icon stays silent, so a screen reader says it once:

```tsx
<Pressable accessibilityRole="button" accessibilityLabel="Delete" hitSlop={10} onPress={remove}>
  <TrashIcon />
</Pressable>
```

For an icon that stands alone and means something, use `label`:

```tsx
<CheckIcon label="Paid" />
```

## An icon by name

For names that come from your data:

```tsx
import { Icon, type IconName } from '@editora/react-native-icons';

<Icon name="search" />
<Icon name={item.icon as IconName} />
```

Aliases work too: `close` draws `x`. An unknown name draws nothing. `iconNames` lists every name, and `getIconComponent(name)` returns the component. To search icons by meaning, use `searchIcons` from `@editora/icons`.

## Your own icons

```tsx
import { defineIcon } from '@editora/react-native-icons/define';

export const WaveIcon = defineIcon({
  name: 'wave',
  viewBox: '0 0 24 24',
  variants: {
    outline: { nodes: [{ tag: 'path', attrs: { d: 'M3 12c3-6 6-6 9 0s6 6 9 0' } }] },
  },
});
```

The definition has the same shape as in `@editora/icons`, so one file can serve the web and the app. A path without a fill or a stroke is drawn as a line in the icon's color. Set `rtlMirror: true` on an icon that points somewhere.

## Differences from `@editora/react-icons`

- The default size is 24, not 15, and the default color is black, because React Native has no `currentColor` to inherit.
- `label` replaces `title`, `ariaLabel` and `decorative`.
- `size` is a number.
- `rotate` always turns clockwise, also on a flipped icon.
- There is no `registerIcon`: use `defineIcon`.

## License

MIT
