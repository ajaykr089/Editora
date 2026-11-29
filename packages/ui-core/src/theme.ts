import { deriveSemanticTokens } from './semantic-tokens';

type ThemeScale = Record<string, string>;
export type ThemeMode = 'light' | 'dark';

export type AccentPaletteName = 'amber' | 'blue' | 'green' | 'red' | 'gray';

export interface AccentPaletteTokens {
  scale: ThemeScale;
  alphaScale: ThemeScale;
  contrast: string;
  surface: string;
  indicator: string;
  track: string;
}

export interface ThemeTokens {
  colors: {
    primary: string;
    primaryHover?: string;
    foregroundOnPrimary?: string;
    background?: string;
    surface?: string;
    surfaceAlt?: string;
    text?: string;
    muted?: string;
    border?: string;
    focusRing?: string;
    success?: string;
    danger?: string;
    warning?: string;
    info?: string;
  };
  palette?: {
    gray?: ThemeScale;
    grayAlpha?: ThemeScale;
    blackAlpha?: ThemeScale;
    whiteAlpha?: ThemeScale;
    accent?: ThemeScale;
    accentAlpha?: ThemeScale;
    accentContrast?: string;
    accentSurface?: string;
    accentIndicator?: string;
    accentTrack?: string;
  };
  surfaces?: {
    background?: string;
    surface?: string;
    panel?: string;
    panelSolid?: string;
    panelTranslucent?: string;
    overlay?: string;
    transparent?: string;
  };
  radius?: string;
  radiusScale?: ThemeScale;
  shadows?: {
    sm?: string;
    md?: string;
    lg?: string;
    '1'?: string;
    '2'?: string;
    '3'?: string;
    '4'?: string;
    '5'?: string;
    '6'?: string;
  };
  spacing?: { xs?: string; sm?: string; md?: string; lg?: string; xl?: string; xxl?: string };
  /**
   * App-wide density. Rescales the shared control tokens (--ui-control-height-*, -padding-inline-*,
   * -font-size-*) that buttons, inputs, selects, tabs and the other controls size themselves from,
   * and the --ui-density-gap spacing. A component's own `density` attribute still overrides it.
   */
  density?: 'compact' | 'default' | 'comfortable';
  spaceScale?: ThemeScale;
  typography?: {
    family?: string;
    headingFamily?: string;
    codeFamily?: string;
    size?: { sm?: string; md?: string; lg?: string };
    fontScale?: ThemeScale;
    lineHeight?: ThemeScale;
    letterSpacing?: ThemeScale;
  };
  motion?: { durationShort?: string; durationBase?: string; durationLong?: string; easing?: string };
  effects?: { backdropFilterPanel?: string };
  components?: {
    button?: ThemeScale;
    badge?: ThemeScale;
    blockControls?: ThemeScale;
    box?: ThemeScale;
    breadcrumb?: ThemeScale;
    dropdown?: ThemeScale;
    select?: ThemeScale;
    sidebar?: ThemeScale;
    card?: ThemeScale;
    multiSelect?: ThemeScale;
    navigationMenu?: ThemeScale;
    menubar?: ThemeScale;
    contextMenu?: ThemeScale;
    alert?: ThemeScale;
    alertDialog?: ThemeScale;
    appHeader?: ThemeScale;
    aspectRatio?: ThemeScale;
    avatar?: ThemeScale;
    menu?: ThemeScale;
    panel?: ThemeScale;
    input?: ThemeScale;
  };
  zIndex?: { modal?: number; overlay?: number; toast?: number };
  breakpoints?: { sm?: string; md?: string; lg?: string; xl?: string };
}

const blackAlphaScale: ThemeScale = {
  '1': '#0000000d',
  '2': '#0000001a',
  '3': '#00000026',
  '4': '#0003',
  '5': '#0000004d',
  '6': '#0006',
  '7': '#00000080',
  '8': '#0009',
  '9': '#000000b3',
  '10': '#000c',
  '11': '#000000e6',
  '12': '#000000f2'
};

const whiteAlphaScale: ThemeScale = {
  '1': '#ffffff0d',
  '2': '#ffffff1a',
  '3': '#ffffff26',
  '4': '#fff3',
  '5': '#ffffff4d',
  '6': '#fff6',
  '7': '#ffffff80',
  '8': '#fff9',
  '9': '#ffffffb3',
  '10': '#fffc',
  '11': '#ffffffe6',
  '12': '#fffffff2'
};

export const baselineAccentPalettes: Record<AccentPaletteName, Record<ThemeMode, AccentPaletteTokens>> = {
  amber: {
    light: {
      scale: {
        '1': '#fefdfb',
        '2': '#fefbe9',
        '3': '#fff7c2',
        '4': '#ffee9c',
        '5': '#fbe577',
        '6': '#f3d673',
        '7': '#e9c162',
        '8': '#e2a336',
        '9': '#ffc53d',
        '10': '#ffba18',
        '11': '#ab6400',
        '12': '#4f3422'
      },
      alphaScale: {
        '1': '#c0800004',
        '2': '#f4d10016',
        '3': '#ffde003d',
        '4': '#ffd40063',
        '5': '#f8cf0088',
        '6': '#eab5008c',
        '7': '#dc9b009d',
        '8': '#da8a00c9',
        '9': '#ffb300c2',
        '10': '#ffb300e7',
        '11': '#ab6400',
        '12': '#341500dd'
      },
      contrast: '#21201c',
      surface: '#fefae4cc',
      indicator: '#ffc53d',
      track: '#ffc53d'
    },
    dark: {
      scale: {
        '1': '#16120c',
        '2': '#1d180f',
        '3': '#302008',
        '4': '#3f2700',
        '5': '#4d3000',
        '6': '#5c3d05',
        '7': '#714f19',
        '8': '#8f6424',
        '9': '#ffc53d',
        '10': '#ffd60a',
        '11': '#ffca16',
        '12': '#ffe7b3'
      },
      alphaScale: {
        '1': '#e63c0006',
        '2': '#fd9b000d',
        '3': '#fa820022',
        '4': '#fc820032',
        '5': '#fd8b0041',
        '6': '#fd9b0051',
        '7': '#ffab2567',
        '8': '#ffae3587',
        '9': '#ffc53d',
        '10': '#ffd60a',
        '11': '#ffca16',
        '12': '#ffe7b3'
      },
      contrast: '#21201c',
      surface: '#271f1380',
      indicator: '#ffc53d',
      track: '#ffc53d'
    }
  },
  blue: {
    light: {
      scale: {
        '1': '#fbfdff',
        '2': '#f4faff',
        '3': '#e6f4fe',
        '4': '#d5efff',
        '5': '#c2e5ff',
        '6': '#acd8fc',
        '7': '#8ec8f6',
        '8': '#5eb1ef',
        '9': '#0090ff',
        '10': '#0588f0',
        '11': '#0d74ce',
        '12': '#113264'
      },
      alphaScale: {
        '1': '#0080ff04',
        '2': '#008cff0b',
        '3': '#008ff519',
        '4': '#009eff2a',
        '5': '#0093ff3d',
        '6': '#0088f653',
        '7': '#0083eb71',
        '8': '#0084e6a1',
        '9': '#0090ff',
        '10': '#0086f0fa',
        '11': '#006dcbf2',
        '12': '#002359ee'
      },
      contrast: '#ffffff',
      surface: '#f1f9ffcc',
      indicator: '#0090ff',
      track: '#0090ff'
    },
    dark: {
      scale: {
        '1': '#0d1520',
        '2': '#111927',
        '3': '#0d2847',
        '4': '#003362',
        '5': '#004074',
        '6': '#104d87',
        '7': '#205d9e',
        '8': '#2870bd',
        '9': '#0090ff',
        '10': '#3b9eff',
        '11': '#70b8ff',
        '12': '#c2e6ff'
      },
      alphaScale: {
        '1': '#004df211',
        '2': '#1166fb18',
        '3': '#0077ff3a',
        '4': '#0075ff57',
        '5': '#0081fd6b',
        '6': '#0f89fd7f',
        '7': '#2a91fe98',
        '8': '#3094feb9',
        '9': '#0090ff',
        '10': '#3b9eff',
        '11': '#70b8ff',
        '12': '#c2e6ff'
      },
      contrast: '#ffffff',
      surface: '#0f274380',
      indicator: '#0090ff',
      track: '#0090ff'
    }
  },
  green: {
    light: {
      scale: {
        '1': '#fbfefc',
        '2': '#f4fbf6',
        '3': '#e6f6eb',
        '4': '#d6f1df',
        '5': '#c4e8d1',
        '6': '#adddc0',
        '7': '#8eceaa',
        '8': '#5bb98b',
        '9': '#30a46c',
        '10': '#2b9a66',
        '11': '#218358',
        '12': '#193b2d'
      },
      alphaScale: {
        '1': '#00c04004',
        '2': '#00a32f0b',
        '3': '#00a43319',
        '4': '#00a83829',
        '5': '#019c393b',
        '6': '#00963c52',
        '7': '#00914071',
        '8': '#00924ba4',
        '9': '#008f4acf',
        '10': '#008647d4',
        '11': '#00713fde',
        '12': '#002616e6'
      },
      contrast: '#ffffff',
      surface: '#f1faf4cc',
      indicator: '#30a46c',
      track: '#30a46c'
    },
    dark: {
      scale: {
        '1': '#0e1512',
        '2': '#121b17',
        '3': '#132d21',
        '4': '#113b29',
        '5': '#174933',
        '6': '#20573e',
        '7': '#28684a',
        '8': '#2f7c57',
        '9': '#30a46c',
        '10': '#33b074',
        '11': '#3dd68c',
        '12': '#b1f1cb'
      },
      alphaScale: {
        '1': '#00de4505',
        '2': '#29f99d0b',
        '3': '#22ff991e',
        '4': '#11ff9930',
        '5': '#2bffa23f',
        '6': '#44ffaa4d',
        '7': '#50fdac5f',
        '8': '#54ffad75',
        '9': '#44ffa49f',
        '10': '#43fea4ab',
        '11': '#46fea5d4',
        '12': '#bbffd7ef'
      },
      contrast: '#0f1a14',
      surface: '#13281e80',
      indicator: '#30a46c',
      track: '#30a46c'
    }
  },
  red: {
    light: {
      scale: {
        '1': '#fffcfc',
        '2': '#fff7f7',
        '3': '#feebec',
        '4': '#ffdbdc',
        '5': '#ffcdce',
        '6': '#fdbdbe',
        '7': '#f4a9aa',
        '8': '#eb8e90',
        '9': '#e5484d',
        '10': '#dc3e42',
        '11': '#ce2c31',
        '12': '#641723'
      },
      alphaScale: {
        '1': '#ff000003',
        '2': '#ff000008',
        '3': '#f3000d14',
        '4': '#ff000824',
        '5': '#ff000632',
        '6': '#f8000442',
        '7': '#df000356',
        '8': '#d2000571',
        '9': '#db0007b7',
        '10': '#d10005c1',
        '11': '#c40006d3',
        '12': '#55000de8'
      },
      contrast: '#ffffff',
      surface: '#fff5f5cc',
      indicator: '#e5484d',
      track: '#e5484d'
    },
    dark: {
      scale: {
        '1': '#191111',
        '2': '#201314',
        '3': '#3b1219',
        '4': '#500f1c',
        '5': '#611623',
        '6': '#72232d',
        '7': '#8c333a',
        '8': '#b54548',
        '9': '#e5484d',
        '10': '#ec5d5e',
        '11': '#ff9592',
        '12': '#ffd1d9'
      },
      alphaScale: {
        '1': '#f4121209',
        '2': '#f22f3e11',
        '3': '#ff173f2d',
        '4': '#fe0a3b44',
        '5': '#ff204756',
        '6': '#ff3e5668',
        '7': '#ff536184',
        '8': '#ff5d61b0',
        '9': '#fe4e54e4',
        '10': '#ff6465eb',
        '11': '#ff9592',
        '12': '#ffd1d9'
      },
      contrast: '#ffffff',
      surface: '#32141780',
      indicator: '#e5484d',
      track: '#e5484d'
    }
  },
  gray: {
    light: {
      scale: {
        '1': '#fcfcfc',
        '2': '#f9f9f9',
        '3': '#f0f0f0',
        '4': '#e8e8e8',
        '5': '#e0e0e0',
        '6': '#d9d9d9',
        '7': '#cecece',
        '8': '#bbb',
        '9': '#8d8d8d',
        '10': '#838383',
        '11': '#646464',
        '12': '#202020'
      },
      alphaScale: {
        '1': '#00000003',
        '2': '#00000006',
        '3': '#0000000f',
        '4': '#00000017',
        '5': '#0000001f',
        '6': '#00000026',
        '7': '#00000031',
        '8': '#00000044',
        '9': '#00000072',
        '10': '#0000007c',
        '11': '#0000009b',
        '12': '#000000df'
      },
      contrast: '#ffffff',
      surface: '#f8f8f8cc',
      indicator: '#8d8d8d',
      track: '#8d8d8d'
    },
    dark: {
      scale: {
        '1': '#111',
        '2': '#191919',
        '3': '#222',
        '4': '#2a2a2a',
        '5': '#313131',
        '6': '#3a3a3a',
        '7': '#484848',
        '8': '#606060',
        '9': '#6e6e6e',
        '10': '#7b7b7b',
        '11': '#b4b4b4',
        '12': '#eee'
      },
      alphaScale: {
        '1': '#0000',
        '2': '#ffffff09',
        '3': '#ffffff12',
        '4': '#ffffff1b',
        '5': '#ffffff22',
        '6': '#ffffff2c',
        '7': '#ffffff3b',
        '8': '#ffffff55',
        '9': '#ffffff64',
        '10': '#ffffff72',
        '11': '#ffffffaf',
        '12': '#ffffffed'
      },
      contrast: '#111111',
      surface: '#1d1d1d80',
      indicator: '#7b7b7b',
      track: '#7b7b7b'
    }
  }
};

const baselineLightComponentTokens: NonNullable<ThemeTokens['components']> = {
  button: {
    'classic-after-inset': '2px',
    'classic-box-shadow-top': 'inset 0 0 0 1px var(--gray-a5), inset 0 1px 1px var(--white-a10)',
    'classic-box-shadow-bottom': 'inset 0 4px 2px -2px var(--white-a9), inset 0 2px 1px -1px var(--white-a9)',
    'classic-disabled-box-shadow': 'inset 0 0 0 1px var(--gray-a4), inset 0 1px 1px var(--gray-a1)',
    'classic-active-filter': 'brightness(0.985) saturate(0.98)',
    'solid-active-filter': 'brightness(0.96) saturate(1.02)'
  },
  badge: {
    shadow: 'none'
  },
  blockControls: {
    bg: 'var(--color-panel)',
    border: '1px solid color-mix(in srgb, var(--gray-a5) 80%, transparent)',
    radius: 'var(--ui-radius)',
    shadow: 'var(--shadow-2)',
    gap: '6px',
    padding: '8px',
    'item-radius': 'var(--ui-radius)'
  },
  box: {
    bg: 'var(--color-panel-solid)',
    border: '1px solid color-mix(in srgb, var(--gray-a5) 82%, transparent)',
    radius: 'var(--ui-radius)',
    shadow: 'var(--shadow-2)',
    backdrop: 'var(--backdrop-filter-panel)'
  },
  breadcrumb: {
    radius: 'var(--ui-radius)',
    gap: '8px',
    'font-size': '14px',
    shadow: 'none',
    'item-padding-block': '4px',
    'item-padding-inline': '9px'
  },
  dropdown: {
    bg: 'color-mix(in srgb, var(--color-panel-solid) 98%, transparent)',
    border: '1px solid color-mix(in srgb, var(--gray-a6) 84%, transparent)',
    radius: 'var(--radius-4)',
    shadow: 'var(--shadow-5)',
    backdrop: 'none',
    'content-padding': '0px',
    'min-width': '224px',
    'item-height': '36px',
    'item-padding-x': '12px',
    'item-padding-y': '8px',
    'item-gap': '10px',
    'item-radius': '0px',
    'item-font-size': '14px',
    'item-line-height': '20px',
    'separator-margin': '6px 10px'
  },
  select: {
    bg: 'var(--color-panel-solid)',
    radius: 'var(--ui-radius)',
    shadow: 'none',
    'padding-x': '12px',
    gap: '8px',
    'label-color': 'var(--ui-color-text)',
    'description-color': 'var(--ui-color-muted)',
    'menu-bg': 'var(--color-panel-solid)',
    'menu-color': 'var(--ui-color-text)',
    'menu-border': '1px solid color-mix(in srgb, var(--gray-a5) 80%, transparent)',
    'menu-radius': 'var(--radius-4)',
    'menu-shadow': 'var(--shadow-5)',
    'menu-padding': '8px',
    'menu-min-width': '232px',
    'menu-item-height': '36px',
    'menu-item-padding-x': '12px',
    'menu-item-padding-y': '8px',
    'menu-item-gap': '10px',
    'menu-item-radius': 'var(--radius-2)',
    'menu-item-font-size': '14px',
    'menu-item-line-height': '20px',
    'menu-separator-margin': '6px 10px'
  },
  sidebar: {
    bg: 'var(--color-panel-solid)',
    padding: '12px',
    gap: '12px',
    'header-padding': '6px 8px 10px',
    'item-gap': '8px',
    'section-gap': '10px',
    'section-label-size': '12px',
    'section-label-spacing': '0.06em',
    'submenu-indent': '18px',
    'promo-padding': '18px'
  },
  card: {
    bg: 'var(--color-panel-solid)',
    'hover-shadow': 'var(--shadow-3)',
    'active-shadow': 'var(--shadow-2)',
    'classic-shadow': 'var(--shadow-2)',
    'classic-hover-shadow': 'var(--shadow-3)',
    'classic-active-shadow': 'var(--shadow-2)'
  },
  multiSelect: {
    bg: 'var(--color-panel-solid)',
    radius: 'var(--ui-radius)',
    shadow: 'none',
    'padding-x': '10px',
    'panel-bg': 'var(--color-panel-solid)',
    'panel-border': '1px solid color-mix(in srgb, var(--gray-a5) 84%, transparent)',
    'panel-radius': 'calc(var(--ui-radius) + 2px)',
    'panel-shadow': 'var(--shadow-4)',
    'chip-radius': '999px',
    'chip-gap': '6px',
    'chip-padding-x': '10px',
    'option-radius': '10px',
    'option-gap': '10px',
    'option-padding-x': '10px',
    'option-padding-y': '10px'
  },
  navigationMenu: {
    bg: 'var(--color-panel-solid)',
    padding: '6px',
    gap: '6px',
    'item-padding-x': '12px',
    'item-padding-y': '8px',
    'item-font-size': '14px',
    'item-font-weight': '600',
    'item-line-height': '20px',
    'panel-bg': 'var(--color-panel-solid)',
    'panel-border': '1px solid color-mix(in srgb, var(--gray-a5) 80%, transparent)',
    'panel-radius': 'var(--radius-4)',
    'panel-shadow': 'var(--shadow-3)',
    'panel-padding': '12px'
  },
  menubar: {
    bg: 'var(--color-panel-solid)',
    border: '1px solid color-mix(in srgb, var(--gray-a5) 82%, transparent)',
    radius: 'var(--radius-4)',
    shadow: 'var(--shadow-2)',
    padding: '6px',
    gap: '6px',
    'item-radius': 'var(--radius-2)',
    'item-padding-x': '14px',
    'item-padding-y': '9px',
    'item-font-size': '14px',
    'item-font-weight': '600',
    'item-line-height': '20px',
    'panel-bg': 'var(--color-panel-solid)',
    'panel-color': 'var(--ui-color-text)',
    'panel-border': '1px solid color-mix(in srgb, var(--gray-a5) 80%, transparent)',
    'panel-shadow': 'var(--shadow-5)',
    'panel-radius': 'var(--radius-4)',
    'panel-padding': '8px',
    'panel-min-width': '232px',
    'panel-item-height': '36px',
    'panel-item-padding-x': '12px',
    'panel-item-padding-y': '8px',
    'panel-item-gap': '10px',
    'panel-item-radius': 'var(--radius-2)',
    'panel-item-font-size': '14px',
    'panel-item-line-height': '20px',
    'panel-separator-margin': '6px 10px'
  },
  contextMenu: {
    bg: 'var(--color-panel-solid)',
    border: '1px solid color-mix(in srgb, var(--gray-a5) 80%, transparent)',
    radius: 'var(--radius-4)',
    shadow: 'var(--shadow-5)',
    padding: '8px',
    'min-width': '232px',
    'item-height': '36px',
    'item-padding-x': '12px',
    'item-padding-y': '8px',
    'item-gap': '10px',
    'item-radius': 'var(--radius-2)',
    'item-font-size': '14px',
    'item-line-height': '20px',
    'submenu-radius': 'var(--radius-4)',
    'submenu-padding': '8px'
  },
  alert: {
    bg: 'var(--color-panel-solid)',
    radius: 'var(--ui-radius)',
    'padding-x': '16px',
    'padding-y': '14px',
    gap: 'var(--ui-default-gap)',
    'dismiss-size': '28px'
  },
  alertDialog: {
    bg: 'var(--color-panel-solid)',
    border: '1px solid color-mix(in srgb, var(--gray-a5) 82%, transparent)',
    radius: 'var(--ui-radius)',
    shadow: 'var(--shadow-4)',
    backdrop: 'var(--color-overlay)',
    padding: '20px',
    gap: 'var(--ui-default-gap)',
    'min-width': '360px',
    'max-width': 'min(90vw, 560px)',
    'header-gap': '10px',
    'footer-gap': '10px'
  },
  appHeader: {
    bg: 'var(--color-panel)',
    radius: '0px',
    padding: '16px',
    gap: '12px',
    height: '64px',
    'height-dense': '52px',
    'control-radius': 'var(--ui-radius)'
  },
  aspectRatio: {
    bg: 'var(--color-panel-solid)',
    border: '1px solid color-mix(in srgb, var(--gray-a5) 82%, transparent)',
    radius: 'var(--radius-4)',
    shadow: 'none',
    'empty-bg': 'color-mix(in srgb, var(--accent-a3) 24%, transparent)',
    'badge-radius': '999px'
  },
  avatar: {
    radius: '999px',
    'size-sm': '30px',
    'size-md': '40px',
    'size-lg': '52px',
    'badge-radius': '999px',
    'status-border': '2px solid var(--color-panel-solid)'
  },
  menu: {
    bg: 'var(--color-panel-solid)',
    border: '1px solid color-mix(in srgb, var(--gray-a5) 80%, transparent)',
    radius: 'var(--radius-4)',
    shadow: 'var(--shadow-5)',
    backdrop: 'none',
    'content-padding': '8px',
    'min-width': '232px',
    'item-height': '36px',
    'item-padding-x': '12px',
    'item-padding-y': '8px',
    'item-gap': '10px',
    'item-radius': 'var(--radius-2)',
    'item-font-size': '14px',
    'item-line-height': '20px',
    'separator-margin': '6px 10px'
  },
  panel: {
    bg: 'var(--color-panel)',
    border: '1px solid color-mix(in srgb, var(--gray-a5) 72%, transparent)',
    radius: 'var(--ui-radius)',
    shadow: 'var(--shadow-4)',
    backdrop: 'var(--backdrop-filter-panel)',
    padding: 'var(--ui-default-gap)'
  },
  input: {
    bg: 'var(--color-panel-solid)'
  }
};

const baselineDarkComponentTokens: NonNullable<ThemeTokens['components']> = {
  button: {
    'classic-after-inset': '1px',
    'classic-box-shadow-top': 'inset 0 0 0 1px var(--white-a2), inset 0 4px 2px -2px var(--white-a3), inset 0 1px 1px var(--white-a6), inset 0 -1px 1px var(--black-a6)',
    'classic-box-shadow-bottom': 'inset 0 0 0 1px var(--black-a4), inset 0 -1px 1px var(--black-a8)',
    'classic-disabled-box-shadow': 'inset 0 0 0 1px var(--gray-a5), inset 0 4px 2px -2px var(--gray-a2), inset 0 1px 1px var(--gray-a5), inset 0 -1px 1px var(--black-a3), inset 0 0 0 1px var(--gray-a2)',
    'classic-active-filter': 'brightness(0.94) saturate(0.95)',
    'solid-active-filter': 'brightness(0.92) saturate(1.04)'
  },
  badge: {
    shadow: 'none'
  },
  blockControls: {
    bg: 'var(--color-panel)',
    border: '1px solid color-mix(in srgb, var(--gray-a6) 86%, transparent)',
    radius: 'var(--ui-radius)',
    shadow: 'var(--shadow-2)',
    gap: '6px',
    padding: '8px',
    'item-radius': 'var(--ui-radius)'
  },
  box: {
    bg: 'var(--color-panel-solid)',
    border: '1px solid color-mix(in srgb, var(--gray-a6) 88%, transparent)',
    radius: 'var(--ui-radius)',
    shadow: 'var(--shadow-2)',
    backdrop: 'var(--backdrop-filter-panel)'
  },
  breadcrumb: {
    radius: 'var(--ui-radius)',
    gap: '8px',
    'font-size': '14px',
    shadow: 'none',
    'item-padding-block': '4px',
    'item-padding-inline': '9px'
  },
  dropdown: {
    bg: 'color-mix(in srgb, var(--color-panel-solid) 98%, transparent)',
    border: '1px solid color-mix(in srgb, var(--gray-a6) 84%, transparent)',
    radius: 'var(--radius-4)',
    shadow: 'var(--shadow-5)',
    backdrop: 'none',
    'content-padding': '0px',
    'min-width': '224px',
    'item-height': '36px',
    'item-padding-x': '12px',
    'item-padding-y': '8px',
    'item-gap': '10px',
    'item-radius': '0px',
    'item-font-size': '14px',
    'item-line-height': '20px',
    'separator-margin': '6px 10px'
  },
  select: {
    bg: 'var(--color-panel-solid)',
    radius: 'var(--ui-radius)',
    shadow: 'none',
    'padding-x': '12px',
    gap: '8px',
    'label-color': 'var(--ui-color-text)',
    'description-color': 'var(--ui-color-muted)',
    'menu-bg': 'var(--color-panel-solid)',
    'menu-color': 'var(--ui-color-text)',
    'menu-border': '1px solid color-mix(in srgb, var(--gray-a6) 84%, transparent)',
    'menu-radius': 'var(--radius-4)',
    'menu-shadow': 'var(--shadow-5)',
    'menu-padding': '8px',
    'menu-min-width': '232px',
    'menu-item-height': '36px',
    'menu-item-padding-x': '12px',
    'menu-item-padding-y': '8px',
    'menu-item-gap': '10px',
    'menu-item-radius': 'var(--radius-2)',
    'menu-item-font-size': '14px',
    'menu-item-line-height': '20px',
    'menu-separator-margin': '6px 10px'
  },
  sidebar: {
    bg: 'var(--color-panel-solid)',
    padding: '12px',
    gap: '12px',
    'header-padding': '6px 8px 10px',
    'item-gap': '8px',
    'section-gap': '10px',
    'section-label-size': '12px',
    'section-label-spacing': '0.06em',
    'submenu-indent': '18px',
    'promo-padding': '18px'
  },
  card: {
    bg: 'var(--color-panel-solid)',
    'hover-shadow': 'var(--shadow-3)',
    'active-shadow': 'var(--shadow-2)',
    'classic-shadow': 'var(--shadow-2)',
    'classic-hover-shadow': 'var(--shadow-3)',
    'classic-active-shadow': 'var(--shadow-2)'
  },
  multiSelect: {
    bg: 'var(--color-panel-solid)',
    radius: 'var(--ui-radius)',
    shadow: 'none',
    'padding-x': '10px',
    'panel-bg': 'var(--color-panel-solid)',
    'panel-border': '1px solid color-mix(in srgb, var(--gray-a6) 88%, transparent)',
    'panel-radius': 'calc(var(--ui-radius) + 2px)',
    'panel-shadow': 'var(--shadow-4)',
    'chip-radius': '999px',
    'chip-gap': '6px',
    'chip-padding-x': '10px',
    'option-radius': '10px',
    'option-gap': '10px',
    'option-padding-x': '10px',
    'option-padding-y': '10px'
  },
  navigationMenu: {
    bg: 'var(--color-panel-solid)',
    padding: '6px',
    gap: '6px',
    'item-padding-x': '12px',
    'item-padding-y': '8px',
    'item-font-size': '14px',
    'item-font-weight': '600',
    'item-line-height': '20px',
    'panel-bg': 'var(--color-panel-solid)',
    'panel-border': '1px solid color-mix(in srgb, var(--gray-a6) 84%, transparent)',
    'panel-radius': 'var(--radius-4)',
    'panel-shadow': 'var(--shadow-3)',
    'panel-padding': '12px'
  },
  menubar: {
    bg: 'var(--color-panel-solid)',
    border: '1px solid color-mix(in srgb, var(--gray-a6) 84%, transparent)',
    radius: 'var(--radius-4)',
    shadow: 'var(--shadow-2)',
    padding: '6px',
    gap: '6px',
    'item-radius': 'var(--radius-2)',
    'item-padding-x': '14px',
    'item-padding-y': '9px',
    'item-font-size': '14px',
    'item-font-weight': '600',
    'item-line-height': '20px',
    'panel-bg': 'var(--color-panel-solid)',
    'panel-color': 'var(--ui-color-text)',
    'panel-border': '1px solid color-mix(in srgb, var(--gray-a6) 84%, transparent)',
    'panel-shadow': 'var(--shadow-5)',
    'panel-radius': 'var(--radius-4)',
    'panel-padding': '8px',
    'panel-min-width': '232px',
    'panel-item-height': '36px',
    'panel-item-padding-x': '12px',
    'panel-item-padding-y': '8px',
    'panel-item-gap': '10px',
    'panel-item-radius': 'var(--radius-2)',
    'panel-item-font-size': '14px',
    'panel-item-line-height': '20px',
    'panel-separator-margin': '6px 10px'
  },
  contextMenu: {
    bg: 'var(--color-panel-solid)',
    border: '1px solid color-mix(in srgb, var(--gray-a6) 84%, transparent)',
    radius: 'var(--radius-4)',
    shadow: 'var(--shadow-5)',
    padding: '8px',
    'min-width': '232px',
    'item-height': '36px',
    'item-padding-x': '12px',
    'item-padding-y': '8px',
    'item-gap': '10px',
    'item-radius': 'var(--radius-2)',
    'item-font-size': '14px',
    'item-line-height': '20px',
    'submenu-radius': 'var(--radius-4)',
    'submenu-padding': '8px'
  },
  alert: {
    bg: 'var(--color-panel-solid)',
    radius: 'var(--ui-radius)',
    'padding-x': '16px',
    'padding-y': '14px',
    gap: 'var(--ui-default-gap)',
    'dismiss-size': '28px'
  },
  alertDialog: {
    bg: 'var(--color-panel-solid)',
    border: '1px solid color-mix(in srgb, var(--gray-a6) 88%, transparent)',
    radius: 'var(--ui-radius)',
    shadow: 'var(--shadow-4)',
    backdrop: 'var(--color-overlay)',
    padding: '20px',
    gap: 'var(--ui-default-gap)',
    'min-width': '360px',
    'max-width': 'min(90vw, 560px)',
    'header-gap': '10px',
    'footer-gap': '10px'
  },
  appHeader: {
    bg: 'var(--color-panel)',
    radius: '0px',
    padding: '16px',
    gap: '12px',
    height: '64px',
    'height-dense': '52px',
    'control-radius': 'var(--ui-radius)'
  },
  aspectRatio: {
    bg: 'var(--color-panel-solid)',
    border: '1px solid color-mix(in srgb, var(--gray-a6) 88%, transparent)',
    radius: 'var(--radius-4)',
    shadow: 'none',
    'empty-bg': 'color-mix(in srgb, var(--accent-a3) 20%, transparent)',
    'badge-radius': '999px'
  },
  avatar: {
    radius: '999px',
    'size-sm': '30px',
    'size-md': '40px',
    'size-lg': '52px',
    'badge-radius': '999px',
    'status-border': '2px solid var(--color-panel-solid)'
  },
  menu: {
    bg: 'var(--color-panel-solid)',
    border: '1px solid color-mix(in srgb, var(--gray-a6) 84%, transparent)',
    radius: 'var(--radius-4)',
    shadow: 'var(--shadow-5)',
    backdrop: 'none',
    'content-padding': '8px',
    'min-width': '232px',
    'item-height': '36px',
    'item-padding-x': '12px',
    'item-padding-y': '8px',
    'item-gap': '10px',
    'item-radius': 'var(--radius-2)',
    'item-font-size': '14px',
    'item-line-height': '20px',
    'separator-margin': '6px 10px'
  },
  panel: {
    bg: 'var(--color-panel)',
    border: '1px solid color-mix(in srgb, var(--gray-a6) 84%, transparent)',
    radius: 'var(--ui-radius)',
    shadow: 'var(--shadow-4)',
    backdrop: 'var(--backdrop-filter-panel)',
    padding: 'var(--ui-default-gap)'
  },
  input: {
    bg: 'var(--color-panel-solid)'
  }
};

function relativeLuminance(color: string): number | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(color.trim())?.[1];
  if (!hex) return null;
  const full = hex.length === 3 ? hex.replace(/./g, (c) => c + c) : hex.slice(0, 6);
  const channel = (offset: number) => {
    const value = parseInt(full.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

function contrastRatio(a: string, b: string): number | null {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  if (la === null || lb === null) return null;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * The text colour for a solid fill: the preferred one when it reads at 4.5:1 (WCAG AA), otherwise
 * whichever of white and near-black reads better. Radix's own "contrast" colour for the bright steps
 * (blue #0090ff, gray #8d8d8d) is white, which is only about 3.3:1 on them.
 */
/**
 * The text colour on a solid fill follows the fill. A theme that sets `colors.primary` but not
 * `colors.foregroundOnPrimary` would otherwise keep the baseline's dark amber text colour, which is
 * unreadable on most other fills. With `base` (merging a patch into the current tokens) a primary that
 * changes while the foreground is left as it was (or is just spread along from the old tokens) gets a
 * foreground that reads on the new primary, keeping the old one when it still does. A foreground the
 * patch changes on purpose is left alone.
 */
export function deriveForegroundOnPrimary(
  patch?: Partial<ThemeTokens>,
  base?: Partial<ThemeTokens>
): { foregroundOnPrimary?: string } {
  const colors = patch?.colors;
  if (!colors?.primary) return {};
  const explicit = colors.foregroundOnPrimary;

  if (!base) {
    return explicit ? {} : { foregroundOnPrimary: readableForeground(colors.primary, '#ffffff') };
  }

  if (colors.primary === base.colors?.primary) return {};
  if (explicit && explicit !== base.colors?.foregroundOnPrimary) return {};
  return { foregroundOnPrimary: readableForeground(colors.primary, base.colors?.foregroundOnPrimary || '#ffffff') };
}

export function readableForeground(background: string, preferred: string): string {
  const current = contrastRatio(preferred, background);
  if (current === null || current >= 4.5) return preferred;
  const white = contrastRatio('#ffffff', background) ?? 0;
  const dark = contrastRatio('#111111', background) ?? 0;
  return dark > white ? '#111111' : '#ffffff';
}

function createAccentColorTokens(palette: AccentPaletteTokens) {
  return {
    primary: palette.scale['9'],
    primaryHover: palette.scale['10'] || palette.scale['9'],
    foregroundOnPrimary: readableForeground(palette.scale['9'], palette.contrast),
    focusRing: palette.scale['8'] || palette.scale['9']
    // Not `warning`: a status colour keeps its meaning whatever the brand is (a blue accent gave blue warnings).
  };
}

export const baselineLightTokens: ThemeTokens = {
  colors: {
    primary: '#ffc53d',
    primaryHover: '#ffba18',
    foregroundOnPrimary: '#21201c',
    background: '#ffffff',
    surface: '#fcfcfc',
    surfaceAlt: '#f9f9f9',
    text: '#202020',
    muted: '#646464',
    border: '#0000001f',
    focusRing: '#e2a336',
    success: '#30a46c',
    danger: '#e5484d',
    warning: '#ffc53d',
    info: '#0e7490'
  },
  palette: {
    gray: {
      '1': '#fcfcfc',
      '2': '#f9f9f9',
      '3': '#f0f0f0',
      '4': '#e8e8e8',
      '5': '#e0e0e0',
      '6': '#d9d9d9',
      '7': '#cecece',
      '8': '#bbb',
      '9': '#8d8d8d',
      '10': '#838383',
      '11': '#646464',
      '12': '#202020'
    },
    grayAlpha: {
      '1': '#00000003',
      '2': '#00000006',
      '3': '#0000000f',
      '4': '#00000017',
      '5': '#0000001f',
      '6': '#00000026',
      '7': '#00000031',
      '8': '#00000044',
      '9': '#00000072',
      '10': '#0000007c',
      '11': '#0000009b',
      '12': '#000000df'
    },
    blackAlpha: blackAlphaScale,
    whiteAlpha: whiteAlphaScale,
    accent: {
      ...baselineAccentPalettes.amber.light.scale
    },
    accentAlpha: {
      ...baselineAccentPalettes.amber.light.alphaScale
    },
    accentContrast: baselineAccentPalettes.amber.light.contrast,
    accentSurface: baselineAccentPalettes.amber.light.surface,
    accentIndicator: baselineAccentPalettes.amber.light.indicator,
    accentTrack: baselineAccentPalettes.amber.light.track
  },
  surfaces: {
    background: '#ffffff',
    surface: '#fcfcfc',
    panel: '#ffffffcc',
    panelSolid: '#ffffff',
    panelTranslucent: '#ffffffcc',
    overlay: 'rgba(2, 6, 23, 0.52)',
    transparent: 'transparent'
  },
  radius: '6px',
  radiusScale: {
    '1': '3px',
    '2': '4px',
    '3': '6px',
    '4': '8px',
    '5': '12px',
    '6': '16px'
  },
  shadows: {
    sm: '0 0 0 1px var(--gray-a3),0 0 0 0.5px var(--black-a1),0 1px 1px 0 var(--gray-a2),0 2px 1px -1px var(--black-a1),0 1px 3px 0 var(--black-a1)',
    md: '0 0 0 1px var(--gray-a3),0 2px 3px -2px var(--gray-a3),0 3px 12px -4px var(--black-a2),0 4px 16px -8px var(--black-a2)',
    lg: '0 0 0 1px var(--gray-a3),0 8px 40px var(--black-a1),0 12px 32px -16px var(--gray-a3)',
    '1': 'inset 0 0 0 1px var(--gray-a5),inset 0 1.5px 2px 0 var(--gray-a2),inset 0 1.5px 2px 0 var(--black-a2)',
    '2': '0 0 0 1px var(--gray-a3),0 0 0 0.5px var(--black-a1),0 1px 1px 0 var(--gray-a2),0 2px 1px -1px var(--black-a1),0 1px 3px 0 var(--black-a1)',
    '3': '0 0 0 1px var(--gray-a3),0 2px 3px -2px var(--gray-a3),0 3px 12px -4px var(--black-a2),0 4px 16px -8px var(--black-a2)',
    '4': '0 0 0 1px var(--gray-a3),0 8px 40px var(--black-a1),0 12px 32px -16px var(--gray-a3)',
    '5': '0 0 0 1px var(--gray-a3),0 12px 60px var(--black-a3),0 12px 32px -16px var(--gray-a5)',
    '6': '0 0 0 1px var(--gray-a3),0 12px 60px var(--black-a3),0 16px 64px var(--gray-a2),0 16px 36px -20px var(--gray-a7)'
  },
  spacing: {
    xs: '4px',
    sm: '8px',
    md: '12px',
    lg: '24px',
    xl: '32px',
    xxl: '48px'
  },
  spaceScale: {
    '1': '4px',
    '2': '8px',
    '3': '12px',
    '4': '16px',
    '5': '24px',
    '6': '32px',
    '7': '40px',
    '8': '48px',
    '9': '64px'
  },
  typography: {
    family:
      '-apple-system,BlinkMacSystemFont,"Segoe UI (Custom)",Roboto,"Helvetica Neue","Open Sans (Custom)",system-ui,sans-serif,"Apple Color Emoji","Segoe UI Emoji"',
    headingFamily:
      '-apple-system,BlinkMacSystemFont,"Segoe UI (Custom)",Roboto,"Helvetica Neue","Open Sans (Custom)",system-ui,sans-serif,"Apple Color Emoji","Segoe UI Emoji"',
    codeFamily:
      '"Menlo","Consolas (Custom)","Bitstream Vera Sans Mono",monospace,"Apple Color Emoji","Segoe UI Emoji"',
    size: { sm: '12px', md: '14px', lg: '16px' },
    fontScale: {
      '1': '12px',
      '2': '14px',
      '3': '16px',
      '4': '18px',
      '5': '20px',
      '6': '24px',
      '7': '28px',
      '8': '35px',
      '9': '60px'
    },
    lineHeight: {
      '1': '16px',
      '2': '20px',
      '3': '24px',
      '4': '26px',
      '5': '28px',
      '6': '30px',
      '7': '36px',
      '8': '40px',
      '9': '60px'
    },
    letterSpacing: {
      '1': '0.0025em',
      '2': '0em',
      '3': '0em',
      '4': '-0.0025em',
      '5': '-0.005em',
      '6': '-0.00625em',
      '7': '-0.0075em',
      '8': '-0.01em',
      '9': '-0.025em'
    }
  },
  motion: {
    durationShort: '120ms',
    durationBase: '180ms',
    durationLong: '260ms',
    easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)'
  },
  effects: {
    backdropFilterPanel: 'blur(64px)'
  },
  components: baselineLightComponentTokens,
  zIndex: { modal: 1000, overlay: 900, toast: 1100 },
  breakpoints: { sm: '640px', md: '768px', lg: '1024px' }
};

export const baselineDarkTokens: ThemeTokens = {
  ...baselineLightTokens,
  colors: {
    primary: '#ffc53d',
    primaryHover: '#ffd60a',
    foregroundOnPrimary: '#21201c',
    background: '#111111',
    surface: '#111111',
    surfaceAlt: '#191919',
    text: '#eeeeee',
    muted: '#b4b4b4',
    border: '#ffffff22',
    focusRing: '#ffc53d',
    success: '#30a46c',
    danger: '#e5484d',
    warning: '#ffc53d',
    info: '#4cc3d6'
  },
  palette: {
    ...baselineLightTokens.palette,
    gray: {
      '1': '#111',
      '2': '#191919',
      '3': '#222',
      '4': '#2a2a2a',
      '5': '#313131',
      '6': '#3a3a3a',
      '7': '#484848',
      '8': '#606060',
      '9': '#6e6e6e',
      '10': '#7b7b7b',
      '11': '#b4b4b4',
      '12': '#eee'
    },
    grayAlpha: {
      '1': '#0000',
      '2': '#ffffff09',
      '3': '#ffffff12',
      '4': '#ffffff1b',
      '5': '#ffffff22',
      '6': '#ffffff2c',
      '7': '#ffffff3b',
      '8': '#ffffff55',
      '9': '#ffffff64',
      '10': '#ffffff72',
      '11': '#ffffffaf',
      '12': '#ffffffed'
    },
    blackAlpha: blackAlphaScale,
    whiteAlpha: whiteAlphaScale,
    accent: {
      ...baselineAccentPalettes.amber.dark.scale
    },
    accentAlpha: {
      ...baselineAccentPalettes.amber.dark.alphaScale
    },
    accentContrast: baselineAccentPalettes.amber.dark.contrast,
    accentSurface: baselineAccentPalettes.amber.dark.surface,
    accentIndicator: baselineAccentPalettes.amber.dark.indicator,
    accentTrack: baselineAccentPalettes.amber.dark.track
  },
  surfaces: {
    background: '#111111',
    surface: '#111111',
    panel: '#21212180',
    panelSolid: '#191919',
    panelTranslucent: '#21212180',
    overlay: 'rgba(0, 0, 0, 0.72)',
    transparent: 'transparent'
  },
  shadows: {
    sm: '0 0 0 1px var(--gray-a6),0 0 0 0.5px var(--black-a3),0 1px 1px 0 var(--black-a6),0 2px 1px -1px var(--black-a6),0 1px 3px 0 var(--black-a5)',
    md: '0 0 0 1px var(--gray-a6),0 2px 3px -2px var(--black-a3),0 3px 8px -2px var(--black-a6),0 4px 12px -4px var(--black-a7)',
    lg: '0 0 0 1px var(--gray-a6),0 8px 40px var(--black-a3),0 12px 32px -16px var(--black-a5)',
    '1': 'inset 0 -1px 1px 0 var(--gray-a3),inset 0 0 0 1px var(--gray-a3),inset 0 3px 4px 0 var(--black-a5),inset 0 0 0 1px var(--gray-a4)',
    '2': '0 0 0 1px var(--gray-a6),0 0 0 0.5px var(--black-a3),0 1px 1px 0 var(--black-a6),0 2px 1px -1px var(--black-a6),0 1px 3px 0 var(--black-a5)',
    '3': '0 0 0 1px var(--gray-a6),0 2px 3px -2px var(--black-a3),0 3px 8px -2px var(--black-a6),0 4px 12px -4px var(--black-a7)',
    '4': '0 0 0 1px var(--gray-a6),0 8px 40px var(--black-a3),0 12px 32px -16px var(--black-a5)',
    '5': '0 0 0 1px var(--gray-a6),0 12px 60px var(--black-a5),0 12px 32px -16px var(--black-a7)',
    '6': '0 0 0 1px var(--gray-a6),0 12px 60px var(--black-a4),0 16px 64px var(--black-a6),0 16px 36px -20px var(--black-a11)'
  },
  components: baselineDarkComponentTokens
};

export const defaultTokens: ThemeTokens = baselineLightTokens;

const registeredHosts = new Set<HTMLElement>();

function mergeScale(base?: ThemeScale | null, patch?: ThemeScale | null): ThemeScale | undefined {
  if (!base && !patch) return undefined;
  return { ...(base || {}), ...(patch || {}) };
}

// A theme that changes `colors.background` / `colors.surface` (a dark theme, say) but not `surfaces`
// would otherwise keep the baseline's light panels, so cards, menus and sidebars stayed white under
// light text. Surfaces the author did not set follow the colours they did.
export function deriveThemeSurfaces(overrides?: Partial<ThemeTokens>): NonNullable<ThemeTokens['surfaces']> {
  const colors = overrides?.colors;
  const explicit = overrides?.surfaces || {};
  const derived: NonNullable<ThemeTokens['surfaces']> = {};
  if (!colors) return derived;

  if (colors.background && !explicit.background) derived.background = colors.background;
  if (colors.surface) {
    const translucent = `color-mix(in srgb, ${colors.surface} 80%, transparent)`;
    if (!explicit.surface) derived.surface = colors.surface;
    if (!explicit.panelSolid) derived.panelSolid = colors.surface;
    if (!explicit.panel) derived.panel = translucent;
    if (!explicit.panelTranslucent) derived.panelTranslucent = translucent;
  }
  return derived;
}

export function createThemeTokens(overrides?: Partial<ThemeTokens>, options?: { accentPalette?: AccentPaletteName; mode?: ThemeMode }): ThemeTokens {
  const mode = options?.mode || 'light';
  const base = mode === 'dark' ? baselineDarkTokens : baselineLightTokens;
  const paletteName = options?.accentPalette;
  const accentPalette = paletteName ? baselineAccentPalettes[paletteName][mode] : null;
  const accentPatch = accentPalette
    ? {
        colors: {
          ...createAccentColorTokens(accentPalette)
        },
        palette: {
          accent: accentPalette.scale,
          accentAlpha: accentPalette.alphaScale,
          accentContrast: accentPalette.contrast,
          accentSurface: accentPalette.surface,
          accentIndicator: accentPalette.indicator,
          accentTrack: accentPalette.track
        }
      }
    : null;

  const merged = {
    ...base,
    ...overrides,
    colors: {
      ...base.colors,
      ...(accentPatch?.colors || {}),
      ...(overrides?.colors || {}),
      ...deriveForegroundOnPrimary(overrides),
      // A new brand colour brings its focus ring with it: keeping the baseline's amber ring put a
      // gold outline on every focused field of a violet (or teal, or copper) app.
      ...(overrides?.colors?.primary && !overrides.colors.focusRing && !accentPatch
        ? { focusRing: overrides.colors.primary }
        : {})
    },
    palette: {
      ...(base.palette || {}),
      ...(accentPatch?.palette || {}),
      ...(overrides?.palette || {}),
      gray: mergeScale(base.palette?.gray, overrides?.palette?.gray),
      grayAlpha: mergeScale(base.palette?.grayAlpha, overrides?.palette?.grayAlpha),
      blackAlpha: mergeScale(base.palette?.blackAlpha, overrides?.palette?.blackAlpha),
      whiteAlpha: mergeScale(base.palette?.whiteAlpha, overrides?.palette?.whiteAlpha),
      accent: mergeScale(accentPalette?.scale || base.palette?.accent, overrides?.palette?.accent),
      accentAlpha: mergeScale(accentPalette?.alphaScale || base.palette?.accentAlpha, overrides?.palette?.accentAlpha)
    },
    surfaces: {
      ...(base.surfaces || {}),
      ...deriveThemeSurfaces(overrides),
      ...(overrides?.surfaces || {})
    },
    shadows: {
      ...(base.shadows || {}),
      ...(overrides?.shadows || {})
    },
    spacing: {
      ...(base.spacing || {}),
      ...(overrides?.spacing || {})
    },
    spaceScale: mergeScale(base.spaceScale, overrides?.spaceScale),
    radiusScale: mergeScale(base.radiusScale, overrides?.radiusScale),
    typography: {
      ...(base.typography || {}),
      ...(overrides?.typography || {}),
      size: {
        ...(base.typography?.size || {}),
        ...(overrides?.typography?.size || {})
      },
      fontScale: mergeScale(base.typography?.fontScale, overrides?.typography?.fontScale),
      lineHeight: mergeScale(base.typography?.lineHeight, overrides?.typography?.lineHeight),
      letterSpacing: mergeScale(base.typography?.letterSpacing, overrides?.typography?.letterSpacing)
    },
    motion: {
      ...(base.motion || {}),
      ...(overrides?.motion || {})
    },
    effects: {
      ...(base.effects || {}),
      ...(overrides?.effects || {})
    },
    components: {
      ...(base.components || {}),
      ...(overrides?.components || {}),
      button: mergeScale(base.components?.button, overrides?.components?.button),
      badge: mergeScale(base.components?.badge, overrides?.components?.badge),
      dropdown: mergeScale(base.components?.dropdown, overrides?.components?.dropdown),
      select: mergeScale(base.components?.select, overrides?.components?.select),
      sidebar: mergeScale(base.components?.sidebar, overrides?.components?.sidebar),
      card: mergeScale(base.components?.card, overrides?.components?.card),
      navigationMenu: mergeScale(base.components?.navigationMenu, overrides?.components?.navigationMenu),
      blockControls: mergeScale(base.components?.blockControls, overrides?.components?.blockControls),
      box: mergeScale(base.components?.box, overrides?.components?.box),
      breadcrumb: mergeScale(base.components?.breadcrumb, overrides?.components?.breadcrumb),
      contextMenu: mergeScale(base.components?.contextMenu, overrides?.components?.contextMenu),
      menubar: mergeScale(base.components?.menubar, overrides?.components?.menubar),
      alert: mergeScale(base.components?.alert, overrides?.components?.alert),
      alertDialog: mergeScale(base.components?.alertDialog, overrides?.components?.alertDialog),
      appHeader: mergeScale(base.components?.appHeader, overrides?.components?.appHeader),
      aspectRatio: mergeScale(base.components?.aspectRatio, overrides?.components?.aspectRatio),
      avatar: mergeScale(base.components?.avatar, overrides?.components?.avatar),
      menu: mergeScale(base.components?.menu, overrides?.components?.menu),
      multiSelect: mergeScale(base.components?.multiSelect, overrides?.components?.multiSelect),
      panel: mergeScale(base.components?.panel, overrides?.components?.panel),
      input: mergeScale(base.components?.input, overrides?.components?.input)
    },
    zIndex: {
      ...(base.zIndex || {}),
      ...(overrides?.zIndex || {})
    },
    breakpoints: {
      ...(base.breakpoints || {}),
      ...(overrides?.breakpoints || {})
    }
  } satisfies ThemeTokens;

  return merged;
}

export function withAccentPalette(tokens: ThemeTokens | Partial<ThemeTokens>, palette: AccentPaletteName, mode: ThemeMode = 'light'): ThemeTokens {
  const paletteTokens = baselineAccentPalettes[palette][mode];
  const next = tokens as Partial<ThemeTokens>;
  return createThemeTokens(
    {
      ...next,
      colors: {
        ...(next.colors || {}),
        ...createAccentColorTokens(paletteTokens)
      },
      palette: {
        ...(next.palette || {}),
        accent: paletteTokens.scale,
        accentAlpha: paletteTokens.alphaScale,
        accentContrast: paletteTokens.contrast,
        accentSurface: paletteTokens.surface,
        accentIndicator: paletteTokens.indicator,
        accentTrack: paletteTokens.track
      }
    },
    { mode }
  );
}

type VariableMap = Record<string, string>;

function setOn(vars: VariableMap, name: string, value: string) {
  vars[name] = value;
}

function addScaleVariables(vars: VariableMap, prefix: string, scale?: ThemeScale | null) {
  if (!scale) return;
  Object.entries(scale).forEach(([key, value]) => {
    if (typeof value === 'string' && value) {
      vars[`${prefix}${key}`] = value;
    }
  });
}

export function registerThemeHost(el: HTMLElement) {
  if (!el) return;
  registeredHosts.add(el);
}

/**
 * Every CSS custom property a theme defines, as a name -> value map: the single source for
 * `applyTheme` (inline style), `themeToCss` (a stylesheet, e.g. for SSR) and the tests.
 */
export function themeToVariables(tokens: ThemeTokens): Record<string, string> {
  return resolvedThemeVariables(createThemeTokens(tokens));
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

function hexToRgb(color: string): [number, number, number] | null {
  const m = HEX.exec(color.trim());
  if (!m) return null;
  const full = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

function mixHex(a: string, b: string, amountOfB: number): string | null {
  const ra = hexToRgb(a);
  const rb = hexToRgb(b);
  if (!ra || !rb) return null;
  const out = ra.map((v, i) => Math.round(v + (rb[i] - v) * amountOfB));
  return '#' + out.map((v) => v.toString(16).padStart(2, '0')).join('');
}

/**
 * Readable versions of the status colours. The theme's `danger`, `success` and `warning` are fill and
 * icon colours (the Radix step 9 family): used as TEXT they read at only about 3-4:1 on white. These are
 * the same hues pulled toward the text colour until they read at 4.5:1 or better on the surface and on
 * their own soft tint, and, for danger and success, the same hue darkened until white text on it does.
 */
function deriveStatusTokens(tokens: ThemeTokens): VariableMap {
  const out: VariableMap = {};
  const c = tokens.colors;
  const surface = c.surface || c.background;
  const text = c.text;
  if (!surface || !text) return out;
  const tones: Array<[string, string | undefined]> = [
    // the accent's text step (Radix step 11) can sit just under 4.5:1 (amber is 4.49:1 on near-white)
    ['accent', tokens.palette?.accent?.['11'] || c.primary],
    ['danger', c.danger],
    ['success', c.success],
    ['warning', c.warning],
    ['info', c.info]
  ];
  for (const [tone, base] of tones) {
    if (!base) continue;
    if (!hexToRgb(base)) {
      // not a hex colour: let the browser do the mixing, with a fixed share of the text colour
      out[`--ui-color-${tone}-text`] = `color-mix(in srgb, ${base} 62%, ${text})`;
      continue;
    }
    const tint = mixHex(base, surface, 0.86);
    let textColor = base;
    for (let step = 0; step <= 18; step += 1) {
      const candidate = mixHex(base, text, step * 0.05);
      if (!candidate) break;
      textColor = candidate;
      const onSurface = contrastRatio(candidate, surface) ?? 0;
      const onTint = tint ? contrastRatio(candidate, tint) ?? 0 : onSurface;
      if (onSurface >= 5.5 && onTint >= 5) break;
    }
    out[`--ui-color-${tone}-text`] = textColor;

    if (tone === 'danger' || tone === 'success') {
      let solid = base;
      for (let step = 0; step <= 12; step += 1) {
        const candidate = mixHex(base, '#000000', step * 0.05);
        if (!candidate) break;
        solid = candidate;
        if ((contrastRatio('#ffffff', candidate) ?? 0) >= 4.6) break;
      }
      out[`--ui-color-${tone}-solid`] = solid;
      out[`--ui-color-foreground-on-${tone}`] = '#ffffff';
    }
  }
  return out;
}

/**
 * A theme that only sets raw colours (a dark background, a blue primary) still carries the light
 * baseline's gray and amber 12-step scales, so the derived roles (fill, line, soft accent) would
 * stay light and amber on it. When the scales disagree with the theme's own colours, rebuild the
 * affected steps from those colours so a scoped dark or custom-accent theme stays coherent.
 */
function harmonizeScales(tokens: ThemeTokens): ThemeTokens {
  const c = tokens.colors;
  const palette = tokens.palette;
  if (!palette || !c) return tokens;
  const mix = (color: string, percent: number, base: string) => `color-mix(in srgb, ${color} ${percent}%, ${base})`;
  const surface = c.surface || c.background;
  const text = c.text;
  let gray = palette.gray;
  let accent = palette.accent;

  const backgroundLuminance = c.background ? relativeLuminance(c.background) : null;
  const grayBase = gray?.['1'] ? relativeLuminance(gray['1']) : null;
  if (surface && text && backgroundLuminance !== null && grayBase !== null && backgroundLuminance < 0.4 !== grayBase < 0.4) {
    gray = {
      ...gray,
      '2': mix(text, 4, surface),
      '3': mix(text, 8, surface),
      '4': mix(text, 12, surface),
      '5': mix(text, 16, surface),
      '6': mix(text, 20, surface),
      '7': mix(text, 28, surface),
      '8': mix(text, 40, surface),
      '11': c.muted || text,
      '12': text
    };
  }

  const solid = accent?.['9'];
  if (surface && text && c.primary && solid && solid.trim().toLowerCase() !== c.primary.trim().toLowerCase()) {
    accent = {
      ...accent,
      '2': mix(c.primary, 6, surface),
      '3': mix(c.primary, 14, surface),
      '4': mix(c.primary, 20, surface),
      '5': mix(c.primary, 26, surface),
      '7': mix(c.primary, 42, surface),
      '9': c.primary,
      '10': c.primaryHover || c.primary,
      '11': mix(c.primary, 60, text)
    };
  }

  if (gray === palette.gray && accent === palette.accent) return tokens;
  return { ...tokens, palette: { ...palette, gray, accent } };
}

function resolvedThemeVariables(raw: ThemeTokens): VariableMap {
  const next = harmonizeScales(raw);
  const target: VariableMap = {};
  setOn(target, '--ui-color-primary', next.colors.primary);
  setOn(target, '--ui-color-primary-hover', next.colors.primaryHover || next.colors.primary);
  setOn(target, '--ui-color-foreground-on-primary', next.colors.foregroundOnPrimary || '#ffffff');
  setOn(target, '--ui-color-background', next.colors.background || '#ffffff');
  setOn(target, '--ui-color-surface', next.colors.surface || next.colors.background || '#ffffff');
  setOn(target, '--ui-color-surface-alt', next.colors.surfaceAlt || next.colors.surface || '#f9f9f9');
  setOn(target, '--ui-color-text', next.colors.text || '#202020');
  setOn(target, '--ui-color-muted', next.colors.muted || '#646464');
  setOn(target, '--ui-color-border', next.colors.border || '#0000001f');
  setOn(target, '--ui-color-focus-ring', next.colors.focusRing || next.colors.primary);
  setOn(target, '--ui-color-success', next.colors.success || '#30a46c');
  setOn(target, '--ui-color-danger', next.colors.danger || '#e5484d');
  setOn(target, '--ui-color-warning', next.colors.warning || next.colors.primary);

  setOn(target, '--ui-primary', next.colors.primary);
  setOn(target, '--ui-primary-hover', next.colors.primaryHover || next.colors.primary);
  setOn(target, '--ui-foreground', next.colors.foregroundOnPrimary || '#ffffff');
  setOn(target, '--ui-background', next.colors.background || '#ffffff');
  setOn(target, '--ui-surface', next.colors.surface || next.colors.background || '#ffffff');
  setOn(target, '--ui-surface-alt', next.colors.surfaceAlt || next.colors.surface || '#f9f9f9');
  setOn(target, '--ui-text', next.colors.text || '#202020');
  setOn(target, '--ui-muted', next.colors.muted || '#646464');
  setOn(target, '--ui-border', next.colors.border || '#0000001f');
  setOn(target, '--ui-focus-ring', next.colors.focusRing || next.colors.primary);
  setOn(target, '--ui-success', next.colors.success || '#30a46c');
  setOn(target, '--ui-error', next.colors.danger || '#e5484d');
  setOn(target, '--ui-warning', next.colors.warning || next.colors.primary);

  setOn(target, '--ui-radius', next.radius || '6px');
  setOn(target, '--ui-space-xs', next.spacing?.xs || '4px');
  setOn(target, '--ui-space-sm', next.spacing?.sm || '8px');
  setOn(target, '--ui-space-md', next.spacing?.md || '12px');
  setOn(target, '--ui-space-lg', next.spacing?.lg || '24px');
  setOn(target, '--ui-space-xl', next.spacing?.xl || '32px');
  setOn(target, '--ui-space-xxl', next.spacing?.xxl || '48px');
  setOn(target, '--ui-default-gap', next.spacing?.sm || next.spaceScale?.['2'] || '8px');

  setOn(target, '--ui-shadow-sm', next.shadows?.sm || next.shadows?.['2'] || 'none');
  setOn(target, '--ui-shadow-md', next.shadows?.md || next.shadows?.['3'] || 'none');
  setOn(target, '--ui-shadow-lg', next.shadows?.lg || next.shadows?.['4'] || 'none');

  setOn(target, '--ui-font-family', next.typography?.family || 'system-ui, sans-serif');
  setOn(target, '--ui-font-family-heading', next.typography?.headingFamily || next.typography?.family || 'system-ui, sans-serif');
  setOn(target, '--ui-font-family-code', next.typography?.codeFamily || 'monospace');
  setOn(target, '--ui-font-size-sm', next.typography?.size?.sm || '12px');
  setOn(target, '--ui-font-size-md', next.typography?.size?.md || '14px');
  setOn(target, '--ui-font-size-lg', next.typography?.size?.lg || '16px');
  setOn(target, '--ui-default-font-size', next.typography?.size?.md || next.typography?.fontScale?.['2'] || '14px');
  setOn(target, '--ui-default-line-height', next.typography?.lineHeight?.['2'] || '20px');
  setOn(target, '--ui-default-letter-spacing', next.typography?.letterSpacing?.['2'] || '0em');

  setOn(target, '--ui-motion-short', next.motion?.durationShort || '120ms');
  setOn(target, '--ui-motion-base', next.motion?.durationBase || '180ms');
  setOn(target, '--ui-motion-long', next.motion?.durationLong || '260ms');
  setOn(target, '--ui-motion-easing', next.motion?.easing || 'cubic-bezier(0.2, 0.8, 0.2, 1)');

  setOn(target, '--ui-z-modal', String(next.zIndex?.modal ?? 1000));
  setOn(target, '--ui-z-overlay', String(next.zIndex?.overlay ?? 900));
  setOn(target, '--ui-z-toast', String(next.zIndex?.toast ?? 1100));
  setOn(target, '--ui-breakpoint-sm', next.breakpoints?.sm || '640px');
  setOn(target, '--ui-breakpoint-md', next.breakpoints?.md || '768px');
  setOn(target, '--ui-breakpoint-lg', next.breakpoints?.lg || '1024px');

  setOn(target, '--color-background', next.surfaces?.background || next.colors.background || '#ffffff');
  setOn(target, '--color-surface', next.surfaces?.surface || next.colors.surface || '#fcfcfc');
  setOn(target, '--color-panel', next.surfaces?.panel || next.surfaces?.panelTranslucent || '#ffffffcc');
  setOn(target, '--color-panel-solid', next.surfaces?.panelSolid || next.colors.surface || '#ffffff');
  setOn(target, '--color-panel-translucent', next.surfaces?.panelTranslucent || '#ffffffcc');
  setOn(target, '--color-overlay', next.surfaces?.overlay || 'rgba(2, 6, 23, 0.52)');
  setOn(target, '--color-transparent', next.surfaces?.transparent || 'transparent');
  setOn(target, '--backdrop-filter-panel', next.effects?.backdropFilterPanel || 'blur(64px)');

  if (next.palette?.accentContrast) setOn(target, '--accent-contrast', next.palette.accentContrast);
  if (next.palette?.accentSurface) setOn(target, '--accent-surface', next.palette.accentSurface);
  if (next.palette?.accentIndicator) setOn(target, '--accent-indicator', next.palette.accentIndicator);
  if (next.palette?.accentTrack) setOn(target, '--accent-track', next.palette.accentTrack);

  addScaleVariables(target, '--gray-', next.palette?.gray);
  addScaleVariables(target, '--gray-a', next.palette?.grayAlpha);
  addScaleVariables(target, '--black-a', next.palette?.blackAlpha);
  addScaleVariables(target, '--white-a', next.palette?.whiteAlpha);
  addScaleVariables(target, '--accent-', next.palette?.accent);
  addScaleVariables(target, '--accent-a', next.palette?.accentAlpha);
  addScaleVariables(target, '--space-', next.spaceScale);
  addScaleVariables(target, '--radius-', next.radiusScale);
  addScaleVariables(target, '--font-size-', next.typography?.fontScale);
  addScaleVariables(target, '--line-height-', next.typography?.lineHeight);
  addScaleVariables(target, '--letter-spacing-', next.typography?.letterSpacing);
  addScaleVariables(target, '--shadow-', next.shadows as ThemeScale | undefined);
  addScaleVariables(target, '--base-button-', next.components?.button);
  addScaleVariables(target, '--base-badge-', next.components?.badge);
  addScaleVariables(target, '--base-dropdown-', next.components?.dropdown);
  addScaleVariables(target, '--base-select-', next.components?.select);
  addScaleVariables(target, '--base-sidebar-', next.components?.sidebar);
  addScaleVariables(target, '--base-block-controls-', next.components?.blockControls);
  addScaleVariables(target, '--base-box-', next.components?.box);
  addScaleVariables(target, '--base-breadcrumb-', next.components?.breadcrumb);
  addScaleVariables(target, '--base-card-', next.components?.card);
  addScaleVariables(target, '--base-multi-select-', next.components?.multiSelect);
  addScaleVariables(target, '--base-navigation-menu-', next.components?.navigationMenu);
  addScaleVariables(target, '--base-menubar-', next.components?.menubar);
  addScaleVariables(target, '--base-context-menu-', next.components?.contextMenu);
  addScaleVariables(target, '--base-alert-', next.components?.alert);
  addScaleVariables(target, '--base-alert-dialog-', next.components?.alertDialog);
  addScaleVariables(target, '--base-app-header-', next.components?.appHeader);
  addScaleVariables(target, '--base-aspect-ratio-', next.components?.aspectRatio);
  addScaleVariables(target, '--base-avatar-', next.components?.avatar);
  addScaleVariables(target, '--base-menu-', next.components?.menu);
  addScaleVariables(target, '--base-panel-', next.components?.panel);
  addScaleVariables(target, '--base-input-', next.components?.input);

  Object.assign(target, deriveSemanticTokens(next));
  Object.assign(target, deriveStatusTokens(next));
  // Text on a solid warning fill: white when it reads, dark when the warning colour is light (amber).
  setOn(target, '--ui-color-foreground-on-warning', readableForeground(next.colors.warning || next.colors.primary, '#ffffff'));
  return target;
}

function applyThemeToTarget(target: HTMLElement, vars: VariableMap) {
  Object.entries(vars).forEach(([name, value]) => {
    try {
      target.style.setProperty(name, value);
    } catch {
      // no-op
    }
  });
}

/** The theme as CSS text, e.g. `themeToCss(tokens, ':root')`, for a static or server-rendered stylesheet. */
export function themeToCss(tokens: ThemeTokens, selector = ':root'): string {
  const body = Object.entries(themeToVariables(tokens))
    .map(([name, value]) => `  ${name}: ${value};`)
    .join('\n');
  return `${selector} {\n${body}\n}\n`;
}

type ThemeRoot = ShadowRoot | Document | HTMLElement | null;

function resolveStyleRoot(root: ThemeRoot): HTMLElement {
  if (root === document) return document.documentElement;
  if (root instanceof ShadowRoot) return root.host as HTMLElement;
  return root as HTMLElement;
}

export function applyTheme(
  tokens: ThemeTokens,
  root: ThemeRoot = typeof document !== 'undefined' ? document : null
) {
  if (!root) return;
  const vars = resolvedThemeVariables(createThemeTokens(tokens));
  const isGlobalRoot = root === document || root instanceof ShadowRoot;
  const styleRoot = resolveStyleRoot(root);

  applyThemeToTarget(styleRoot, vars);
  applyColorScheme(styleRoot, vars['--ui-color-background']);

  if (isGlobalRoot) {
    for (const host of registeredHosts) {
      try {
        applyThemeToTarget(host, vars);
        applyColorScheme(host, vars['--ui-color-background']);
      } catch {
        // no-op
      }
    }
  }
}

/**
 * Tell the browser which scheme the painted background belongs to, so what it draws itself (scrollbars,
 * form-control chrome, the canvas behind short pages) matches a dark theme on a light system and the
 * reverse. A background that is not a hex colour leaves the page's own `color-scheme` alone.
 */
function applyColorScheme(target: HTMLElement, background: string | undefined) {
  const luminance = background ? relativeLuminance(background) : null;
  if (luminance === null) return;
  try {
    // 0.179 is where white and black text read equally well: darker backgrounds are dark themes.
    target.style.setProperty('color-scheme', luminance < 0.179 ? 'dark' : 'light');
  } catch {
    // no-op
  }
}

export interface SystemThemeOptions {
  /** Token overrides applied on top of the light baseline. */
  light?: Partial<ThemeTokens>;
  /** Token overrides applied on top of the dark baseline. */
  dark?: Partial<ThemeTokens>;
  accentPalette?: AccentPaletteName;
  root?: ThemeRoot;
}

/**
 * Apply the light or the dark theme to match the operating system, and keep following it
 * while the user changes it. The resolved mode is mirrored as `data-ui-mode` and `color-scheme`
 * on the target, so page CSS can follow it too. Returns a function that stops following.
 */
export function applySystemTheme(options: SystemThemeOptions = {}): () => void {
  const root = options.root === undefined ? (typeof document !== 'undefined' ? document : null) : options.root;
  if (!root) return () => {};

  const media =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  const apply = (dark: boolean) => {
    const mode: ThemeMode = dark ? 'dark' : 'light';
    applyTheme(createThemeTokens(dark ? options.dark : options.light, { accentPalette: options.accentPalette, mode }), root);
    const target = resolveStyleRoot(root);
    target.setAttribute('data-ui-mode', mode);
    target.style.setProperty('color-scheme', mode);
  };

  apply(!!media?.matches);
  if (!media) return () => {};

  const onChange = (event: MediaQueryListEvent) => apply(event.matches);
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }
  media.addListener(onChange);
  return () => media.removeListener(onChange);
}
