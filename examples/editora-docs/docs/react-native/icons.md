---
title: React Native icons for Expo
sidebar_label: Icons
sidebar_position: 8
description: "504 icons for React Native and Expo in outline, solid and duotone, imported one by one so only the ones you use are in the bundle."
keywords: [react native icons, expo icons, svg icons, react-native-svg]
---

# React Native icons for Expo

**Package:** `@editora/react-native-icons`

504 icons for React Native and Expo, drawn with [`react-native-svg`](https://github.com/software-mansion/react-native-svg). The same set as [`@editora/icons`](../packages/icons.md) and [`@editora/react-icons`](../packages/react-icons.md), so an app and its website can share icons and names.

- Import one icon at a time: three icons add about 7 KB to the bundle
- Outline for every icon, solid and duotone for some
- Lines keep their width at every size
- Arrows turn around in right-to-left apps
- Typed names, and a provider for app-wide defaults
- iOS, Android and web

![The icons on an iPhone and an Android phone: in outline, in blue, solid, and in red](/img/react-native/icons.gif)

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

## Examples

### Tab bar

Expo Router and React Navigation tell the icon which color and size fit:

```tsx
import { Tabs } from 'expo-router';
import { HomeIcon } from '@editora/react-native-icons/icons/home';
import { SettingsIcon } from '@editora/react-native-icons/icons/settings';

export default function TabLayout() {
  return (
    <Tabs>
      <Tabs.Screen
        name="index"
        options={{ title: 'Home', tabBarIcon: ({ color, size, focused }) => <HomeIcon color={color} size={size} variant={focused ? 'solid' : 'outline'} /> }}
      />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: ({ color, size }) => <SettingsIcon color={color} size={size} /> }} />
    </Tabs>
  );
}
```

### A search field

```tsx
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { SearchIcon } from '@editora/react-native-icons/icons/search';
import { XIcon } from '@editora/react-native-icons/icons/x';

export function SearchField({ onSearch }: { onSearch: (text: string) => void }) {
  const [text, setText] = useState('');
  const change = (next: string) => {
    setText(next);
    onSearch(next);
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#f4f4f5' }}>
      <SearchIcon size={20} color="#71717a" />
      <TextInput style={{ flex: 1, height: 44 }} accessibilityLabel="Search" value={text} onChangeText={change} />
      {text ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Clear" hitSlop={12} onPress={() => change('')}>
          <XIcon size={18} color="#71717a" />
        </Pressable>
      ) : null}
    </View>
  );
}
```

### A like button

```tsx
import { useState } from 'react';
import { Pressable } from 'react-native';
import { HeartIcon } from '@editora/react-native-icons/icons/heart';

export function LikeButton() {
  const [liked, setLiked] = useState(false);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Like" accessibilityState={{ selected: liked }} hitSlop={10} onPress={() => setLiked(!liked)}>
      <HeartIcon variant={liked ? 'solid' : 'outline'} color={liked ? '#e11d48' : '#52525b'} />
    </Pressable>
  );
}
```

### A list from your server

Only names your app knows become icons. The rest get a fallback:

```tsx
import { Text, View } from 'react-native';
import { getIconComponent } from '@editora/react-native-icons';
import { FileIcon } from '@editora/react-native-icons/icons/file';

export function Categories({ items }: { items: Array<{ id: string; title: string; icon: string }> }) {
  return items.map(({ id, title, icon }) => {
    const Picture = getIconComponent(icon) ?? FileIcon;
    return (
      <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
        <Picture size={20} />
        <Text>{title}</Text>
      </View>
    );
  });
}
```

## Differences from `@editora/react-icons`

- The default size is 24, not 15, and the default color is black, because React Native has no `currentColor` to inherit.
- `label` replaces `title`, `ariaLabel` and `decorative`.
- `size` is a number.
- `rotate` always turns clockwise, also on a flipped icon.
- There is no `registerIcon`: use `defineIcon`.

## Goes well with

- [`@editora/react-native-viewer`](./viewer.md): shows what the editor saved, as native text
- [`@editora/react-native-documents`](./documents.md): Word, PDF and Markdown files, made and read on the phone
- [`@editora/react-native-ai-review`](./ai-review.md): AI edits people accept or reject one by one
- [`@editora/react-native-ui`](./ui.md): buttons, fields, sheets, date pickers and toasts

Each works by itself. None of them needs the others.
