---
title: "Tutorial: theme your app, with dark mode"
description: "Make an Editora theme in the theme builder, apply it with ThemeProvider or plain CSS, follow the system's dark mode, scope a theme to part of a page, and style your own markup with the same tokens."
sidebar_label: "Theme your app"
sidebar_position: 3
keywords: [theme, dark mode, design tokens, brand colour, tailwind, tutorial]
---

# Theme your app, with dark mode

Every Editora component reads its colours, radius, fonts and spacing from `--ui-*` CSS variables, including inside its shadow root. A theme is a set of values for those variables. This tutorial makes one, applies it, adds dark mode, and styles your own markup with the same values.

## 1. Make the theme

Open the [theme builder](../theming/theme-builder.mdx):

1. Pick an accent, or **Your brand colour** and enter its hex value.
2. Set the corner radius, the density and the font.
3. Switch between **Light** and **Dark** to check both.
4. Read the contrast figures: each needs at least **4.5:1** for body text (WCAG AA). For a brand colour, the builder chooses white or near-black button text, whichever reads better.

Copy the **React** snippet. It looks like this:

```tsx
import { createThemeTokens } from '@editora/ui-core';

const tokens = createThemeTokens({
  colors: { primary: '#7c3aed', primaryHover: '#6b32cc', foregroundOnPrimary: '#ffffff', focusRing: '#7c3aed' },
  radius: '10px',
}, { mode: 'light' });
```

`createThemeTokens()` fills in everything you did not set from the light or dark base theme.

## 2. Apply it

**React:** pass the tokens to `ThemeProvider` once, around the app.

```tsx
import { ThemeProvider } from '@editora/ui-react';

export function App() {
  return <ThemeProvider tokens={tokens}><YourApp /></ThemeProvider>;
}
```

**Without React:** copy the **CSS** output from the builder into your stylesheet instead. It is a `:root { --ui-color-primary: …; … }` block.

## 3. Add dark mode

Make the tokens for both modes from the same settings, and choose between them:

```tsx
import * as React from 'react';
import { createThemeTokens } from '@editora/ui-core';
import { ThemeProvider } from '@editora/ui-react';

const brand = { colors: { primary: '#7c3aed' }, radius: '10px' } as const;
const light = createThemeTokens(brand, { mode: 'light' });
const dark = createThemeTokens(brand, { mode: 'dark' });

function useSystemDark() {
  const query = '(prefers-color-scheme: dark)';
  const [isDark, setDark] = React.useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  React.useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return isDark;
}

export function App() {
  const isDark = useSystemDark();
  return <ThemeProvider tokens={isDark ? dark : light}><YourApp /></ThemeProvider>;
}
```

To let people choose instead of following the system, keep their choice in state and pass `dark` or `light` the same way.

**Without React**, one call follows the system setting and keeps following it:

```ts
import { applySystemTheme } from '@editora/ui-core';

applySystemTheme({ light: brand, dark: brand });
```

It also sets `data-ui-mode="light"` or `"dark"` and `color-scheme` on the page, so your own CSS can follow the mode.

**Check your own colours in dark mode.** The components are tested with axe in both modes. Colours you write yourself are not: a hard-coded `color: '#475569'` that reads well on white is unreadable on a dark surface. Use the tokens instead, keeping the light value as a fallback:

```tsx
<p style={{ color: 'var(--ui-color-muted, #475569)' }}>Last saved 2 minutes ago</p>
```

For accent-coloured text, mix the accent with the text colour so it reads in both modes:

```css
color: color-mix(in srgb, var(--ui-color-success, #15803d) 45%, var(--ui-color-text, #0f172a));
```

## 4. Theme part of a page

Use `themeToCss()` to put a different theme on one area, a marketing hero for example:

```ts
import { createThemeTokens, themeToCss } from '@editora/ui-core';

const css = themeToCss(createThemeTokens({ colors: { primary: '#0f766e' } }, { mode: 'dark' }), '.hero');
// <style>{css}</style> … <section className="hero">…</section>
```

Components inside `.hero` use that theme, and the rest of the page keeps its own.

## 5. Style your own markup with the theme

With the [Tailwind preset](../theming/tailwind.md), utilities read the same tokens, so your own markup follows the theme and its dark mode:

```tsx
<aside className="rounded-ui border border-ui-border bg-ui-surface p-4 text-ui-text">
  <h2 className="font-ui-heading">Billing</h2>
  <p className="text-ui-muted">Your plan renews on 1 March.</p>
</aside>
```

Without Tailwind, use the variables directly: `background: var(--ui-color-surface)`.

## Next steps

- Build widgets of your own with the same theme: [headless hooks with Tailwind](./headless-with-tailwind.md).
- Every token and how themes are layered: [Theming overview](../theming/overview.md) and [Dark mode](../theming/dark-mode.md).
