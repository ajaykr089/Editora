// Live examples take the light or dark look of the page they are on.
import React, { useMemo } from 'react';
import { useColorMode } from '@docusaurus/theme-common';
import { applyTheme, createThemeTokens, defaultTokens, type ThemeTokens } from '@editora/ui-core/runtime';
import { ThemeProvider } from '@editora/ui-react';

const darkTokens = createThemeTokens(undefined, { mode: 'dark' });
const isDark = () => document.documentElement.dataset.theme === 'dark';

function onPageTheme(update: () => void) {
  update();
  new MutationObserver(update).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}

// Examples without a ThemeProvider read the tokens from the page itself.
export function followPageTheme() {
  onPageTheme(() => applyTheme(isDark() ? darkTokens : defaultTokens));
}

// <editora-editor> has a theme attribute; an example that sets it keeps its own.
export function themeWebComponents() {
  const ours = new WeakSet<Element>();
  const update = () => {
    for (const editor of document.querySelectorAll('editora-editor')) {
      if (editor.hasAttribute('theme') && !ours.has(editor)) continue;
      ours.add(editor);
      const theme = isDark() ? 'dark' : 'light';
      if (editor.getAttribute('theme') !== theme) editor.setAttribute('theme', theme);
    }
  };
  onPageTheme(update);
  new MutationObserver(update).observe(document.body, { childList: true, subtree: true });
}

type Props = React.ComponentProps<typeof ThemeProvider>;

// The ThemeProvider the examples get. An example's own tokens go on top of the page's look, unless they
// choose a background or text colour: those are a whole theme, and stay as written.
export function PageThemeProvider({ tokens, storageKey = null, ...props }: Props) {
  const { colorMode } = useColorMode();
  const key = JSON.stringify(tokens ?? null);
  const themed = useMemo(() => {
    const own = JSON.parse(key) as Partial<ThemeTokens> | null;
    const wholeTheme = own?.colors && (own.colors.background || own.colors.surface || own.colors.text);
    if (colorMode !== 'dark' || wholeTheme) return own ?? defaultTokens;
    return own ? createThemeTokens(own, { mode: 'dark' }) : darkTokens;
  }, [key, colorMode]);
  return <ThemeProvider {...props} tokens={themed} storageKey={storageKey} />;
}
