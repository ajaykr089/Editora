import { addons } from '@storybook/manager-api';
import { create } from '@storybook/theming/create';

// Storybook's chrome in the shared Editora palette (ink, paper, the logo blue), with the brand linking back
// to editora-free. Dark by default, like the site and the docs: values are from the dark block of
// sites/web/src/styles/tokens.css; the theme API takes plain values. The stories themselves are not
// restyled, so the canvas stays white.
const theme = create({
  base: 'dark',
  brandTitle: 'Editora UI',
  // STORYBOOK_EDITORA_SITE_URL at build time when the site moves to its own domain.
  brandUrl: process.env.STORYBOOK_EDITORA_SITE_URL || 'https://editora-free.netlify.app',
  brandTarget: '_self',
  brandImage: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNjgiIGhlaWdodD0iMzIiIHZpZXdCb3g9IjAgMCAxNjggMzIiPjxzdmcgeD0iMCIgeT0iMiIgd2lkdGg9IjI4IiBoZWlnaHQ9IjI5IiB2aWV3Qm94PSIxMiAxNCAxNjYgMTczIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImEiIHgxPSIxOCIgeTE9IjYyIiB4Mj0iNjciIHkyPSIxNyIgZ3JhZGllbnRVbml0cz0idXNlclNwYWNlT25Vc2UiPjxzdG9wIHN0b3AtY29sb3I9IiMyNTVDRkYiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiMxMkE4RkYiLz48L2xpbmVhckdyYWRpZW50PjxsaW5lYXJHcmFkaWVudCBpZD0iYiIgeDE9IjU0IiB5MT0iMTgiIHgyPSIxNzQiIHkyPSI0NiIgZ3JhZGllbnRVbml0cz0idXNlclNwYWNlT25Vc2UiPjxzdG9wIHN0b3AtY29sb3I9IiMxQjdERkYiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiMwODc4RUEiLz48L2xpbmVhckdyYWRpZW50PjxsaW5lYXJHcmFkaWVudCBpZD0iYyIgeDE9IjE2IiB5MT0iNjEiIHgyPSI1NyIgeTI9IjE0NiIgZ3JhZGllbnRVbml0cz0idXNlclNwYWNlT25Vc2UiPjxzdG9wIHN0b3AtY29sb3I9IiMxNTU3RjQiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiM0QzQ0RjIiLz48L2xpbmVhckdyYWRpZW50PjxsaW5lYXJHcmFkaWVudCBpZD0iZCIgeDE9IjU3IiB5MT0iMTE4IiB4Mj0iMTAxIiB5Mj0iODQiIGdyYWRpZW50VW5pdHM9InVzZXJTcGFjZU9uVXNlIj48c3RvcCBzdG9wLWNvbG9yPSIjM0U1RUY3Ii8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjMzZCOUY4Ii8+PC9saW5lYXJHcmFkaWVudD48bGluZWFyR3JhZGllbnQgaWQ9ImUiIHgxPSI1OSIgeTE9Ijg2IiB4Mj0iMTUxIiB5Mj0iMTE0IiBncmFkaWVudFVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+PHN0b3Agc3RvcC1jb2xvcj0iIzYyNzNGMiIvPjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iIzc2NURFOCIvPjwvbGluZWFyR3JhZGllbnQ+PGxpbmVhckdyYWRpZW50IGlkPSJmIiB4MT0iMTgiIHkxPSIxNTciIHgyPSI4NiIgeTI9IjE1NiIgZ3JhZGllbnRVbml0cz0idXNlclNwYWNlT25Vc2UiPjxzdG9wIHN0b3AtY29sb3I9IiM1RjRBRjMiLz48c3RvcCBvZmZzZXQ9Ii41NSIgc3RvcC1jb2xvcj0iIzZFNTVFRiIvPjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iIzdBNDNENiIvPjwvbGluZWFyR3JhZGllbnQ+PGxpbmVhckdyYWRpZW50IGlkPSJoIiB4MT0iNTciIHkxPSIxNTQiIHgyPSIxNzQiIHkyPSIxODMiIGdyYWRpZW50VW5pdHM9InVzZXJTcGFjZU9uVXNlIj48c3RvcCBzdG9wLWNvbG9yPSIjMzdBOENBIi8+PHN0b3Agb2Zmc2V0PSIuMzUiIHN0b3AtY29sb3I9IiMxNEI5QTgiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiMyRUMzOEQiLz48L2xpbmVhckdyYWRpZW50PjwvZGVmcz48cGF0aCBkPSJNMTcgNjEgTDYyIDE4IEgxMDMgTDU3IDYyIEgxNyBaIiBmaWxsPSJ1cmwoI2EpIi8+PHBhdGggZD0iTTYyIDE4IEgxNzQgTDE0NSA0NiBINjQgQzYwLjIgNDYgNTcgNDkuMiA1NyA1MyBWNjIgTDEwMyAxOCBaIiBmaWxsPSJ1cmwoI2IpIi8+PHBhdGggZD0iTTE3IDYxIEg1NyBWMTE4IEwxNyAxNDUgWiIgZmlsbD0idXJsKCNjKSIvPjxwYXRoIGQ9Ik01NyA4NSBIMTAzIEw3NCAxMTQgSDU3IFoiIGZpbGw9InVybCgjZCkiIG9wYWNpdHk9Ii45MiIvPjxwYXRoIGQ9Ik04NCA4NSBIMTUxIEwxMjIgMTE0IEg1OCBaIiBmaWxsPSJ1cmwoI2UpIi8+PHBhdGggZD0iTTE3IDE1NiBMNTcgMTE4IEw1NyAxNTQgTDg2IDE1NCBMNTYgMTgzIEwzNyAxODMgWiIgZmlsbD0idXJsKCNmKSIvPjxwYXRoIGQ9Ik01NyAxNTQgSDE3NCBMMTQ1IDE4MyBIMzcgTDY2IDE1NCBaIiBmaWxsPSJ1cmwoI2gpIi8+Cjwvc3ZnPjx0ZXh0IHg9IjM4IiB5PSIyMyIgZm9udC1mYW1pbHk9IkludGVyLCAtYXBwbGUtc3lzdGVtLCBCbGlua01hY1N5c3RlbUZvbnQsICdTZWdvZSBVSScsIHNhbnMtc2VyaWYiIGZvbnQtc2l6ZT0iMTkiIGZvbnQtd2VpZ2h0PSI3MDAiIGxldHRlci1zcGFjaW5nPSItMC40IiBmaWxsPSIjZWNlZWYzIj5FZGl0b3JhPC90ZXh0Pjx0ZXh0IHg9IjExNyIgeT0iMjMiIGZvbnQtZmFtaWx5PSJJbnRlciwgLWFwcGxlLXN5c3RlbSwgQmxpbmtNYWNTeXN0ZW1Gb250LCAnU2Vnb2UgVUknLCBzYW5zLXNlcmlmIiBmb250LXNpemU9IjE5IiBmb250LXdlaWdodD0iNTAwIiBmaWxsPSIjOGQ5M2EzIj5VSTwvdGV4dD48L3N2Zz4=',

  colorPrimary: '#eceef3',
  colorSecondary: '#8ea8ff',

  appBg: '#0e1015',
  appContentBg: '#161922',
  appPreviewBg: '#ffffff',
  appBorderColor: '#2a2f3b',
  appBorderRadius: 10,

  fontBase: '"Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  fontCode: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',

  textColor: '#eceef3',
  textInverseColor: '#0e1015',
  textMutedColor: '#a9afbd',

  barTextColor: '#a9afbd',
  barHoverColor: '#eceef3',
  barSelectedColor: '#8ea8ff',
  barBg: '#161922',

  inputBg: '#1c2030',
  inputBorder: '#3a404e',
  inputTextColor: '#eceef3',
  inputBorderRadius: 8,
});

addons.setConfig({ theme });

// Storybook titles every page "<story> ⋅ Storybook" and offers no setting for it; name the product instead.
const BRAND = 'Editora UI';
const retitle = () => {
  const next = document.title
    .replace(/^@storybook\/cli - Storybook$/, BRAND)
    .replace(/ ⋅ Storybook$/, ` ⋅ ${BRAND}`)
    .replace(/^Storybook$/, BRAND);
  if (next !== document.title) document.title = next;
};
const titleEl = document.querySelector('title');
if (titleEl) new MutationObserver(retitle).observe(titleEl, { childList: true, characterData: true, subtree: true });
retitle();
