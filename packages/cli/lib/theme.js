/* `editora theme --brand <colour>`: the accent palette of an Editora UI theme, from one brand colour.
 *
 * It builds the 12-step accent scale ui-core themes use (steps 1-2 backgrounds, 3-5 fills, 6-8 borders, 9-10 the
 * solid brand colour, 11-12 text), for light and dark, in OKLCH: step 9 is the brand colour itself, the other steps
 * follow the lightness and chroma of ui-core's own palettes at the brand's hue. Step 11 (accent text) is made to
 * read on the page (4.5:1). Then it checks the contrast that depends on the brand:
 *   - the text on a solid brand fill (buttons, badges), which needs 4.5:1
 *   - accent text on the page, 4.5:1
 *   - the brand colour against the page, 3:1 (focus rings, checkbox fills: WCAG 1.4.11); when it falls short, the
 *     focus ring uses the accent text colour instead
 * The palette goes through the project's own @editora/ui-core (createThemeTokens), so every derived token matches
 * the version the app runs.
 */
const { parseColor, rgbToOklch, toGamut, toHex, contrast, alphaOver, maxChroma } = require("./color");

/* Per step, from ui-core's own amber, blue, green and red palettes: the OKLCH lightness (blue, green and red
 * averaged), and the chroma as a share of the most the step's lightness and hue allow, relative to the same share
 * at step 9. So a vivid brand gets vivid tints, a muted one muted tints, and yellows (which keep a lot of chroma when
 * light) do not come out grey. Steps 9 and 10 follow the brand colour itself. */
const REFERENCE = {
  light: {
    l: [0.993, 0.982, 0.958, 0.931, 0.899, 0.859, 0.805, 0.731, null, null, 0.552, 0.33],
    c: [0.8, 1, 1, 1, 1, 0.9, 0.8, 0.87, 1, 1, 1, 0.85],
    // The same steps' chroma as a plain fraction of step 9's (blue, green and red averaged).
    abs: [0.02, 0.05, 0.13, 0.22, 0.31, 0.4, 0.52, 0.69, 1, 0.97, 0.9, 0.47]
  },
  dark: {
    l: [0.19, 0.21, 0.266, 0.309, 0.355, 0.403, 0.464, 0.538, null, null, 0.774, 0.905],
    c: [0.33, 0.4, 0.8, 0.98, 0.98, 0.92, 0.87, 0.87, 1, 1.05, 1.1, 1],
    abs: [0.1, 0.13, 0.33, 0.47, 0.53, 0.57, 0.63, 0.73, 1, 0.95, 0.85, 0.38]
  }
};
const BACKGROUND = { light: "#ffffff", dark: "#111111" };
const WHITE = { r: 1, g: 1, b: 1 };

function step(l, c, h) {
  return toGamut({ l: Math.min(1, Math.max(0, l)), c: Math.max(0, c), h });
}

/** Lightness moved in `direction` (-1 darker, +1 lighter) until `ok(colour)`; the reference when it already is. */
function untilReadable(l, c, h, direction, ok) {
  let current = l;
  for (let i = 0; i < 100; i += 1) {
    const colour = step(current, c, h);
    if (ok(colour)) return colour;
    current += direction * 0.01;
    if (current <= 0 || current >= 1) break;
  }
  return step(current, c, h);
}

/** The palette for one mode: { scale, alpha, contrast, surface, ring, checks }. */
function palette(brand, mode, background = BACKGROUND[mode]) {
  const bg = parseColor(background);
  const { l: l9, c: c9, h } = rgbToOklch(brand);
  const ref = REFERENCE[mode];
  // How saturated the brand is for its lightness and hue: 1 is as vivid as sRGB allows.
  const saturation = Math.min(1, c9 / (maxChroma(l9, h) || 1));
  const relative = (i, l) => Math.min(1, saturation * ref.c[i]) * maxChroma(l, h);
  // Tints and text: the geometric mean of the relative chroma and the plain fraction of the brand's. The relative one
  // alone turns cyans neon (they keep a lot of chroma when light); the plain one alone greys out yellows.
  const chroma = (i, l) => (i >= 8 && i <= 10 ? relative(i, l) : Math.sqrt(relative(i, l) * c9 * ref.abs[i]));
  const scale = [];
  for (let i = 0; i < 12; i += 1) {
    if (i === 8) scale.push(brand);
    else if (i === 9) {
      const l10 = l9 + (mode === "light" ? -0.03 : 0.035);
      scale.push(step(l10, chroma(9, l10), h));
    }
    else if (i === 10) {
      // Accent text: the reference lightness, moved until it reads on the page and on step 2.
      scale.push(untilReadable(ref.l[10], chroma(10, ref.l[10]), h, mode === "light" ? -1 : 1, (colour) => contrast(colour, bg) >= 4.5 && contrast(colour, scale[1]) >= 4.5));
    } else scale.push(step(ref.l[i], chroma(i, ref.l[i]), h));
  }
  const dark = step(0.21, Math.min(0.02, c9 * 0.15), h);
  const onWhite = contrast(WHITE, brand);
  const onDark = contrast(dark, brand);
  const foreground = onWhite >= 4.5 || onWhite >= onDark ? WHITE : dark;
  const ring = contrast(brand, bg) >= 3 ? brand : scale[10];
  const hex = scale.map((colour) => toHex(colour));
  const alpha = scale.map((colour) => {
    const over = alphaOver(colour, bg);
    return toHex(over.rgb, over.alpha);
  });
  const surface = mode === "light" ? toHex(scale[1], 0.8) : toHex(scale[2], 0.5);

  const checks = [
    { id: "on-brand", label: "Text on the brand colour (buttons, badges)", ratio: contrast(foreground, brand), needs: 4.5, pair: [toHex(foreground), hex[8]] },
    { id: "accent-text", label: "Accent text on the page", ratio: contrast(scale[10], bg), needs: 4.5, pair: [hex[10], background] },
    { id: "brand-on-page", label: "Brand colour against the page (focus rings, checkboxes)", ratio: contrast(brand, bg), needs: 3, pair: [hex[8], background], ...(ring !== brand ? { note: `focus rings use the accent text colour ${hex[10]} instead` } : {}) }
  ];
  return {
    colors: { primary: hex[8], primaryHover: hex[9], foregroundOnPrimary: toHex(foreground), focusRing: toHex(ring) },
    palette: {
      accent: Object.fromEntries(hex.map((value, i) => [String(i + 1), value])),
      accentAlpha: Object.fromEntries(alpha.map((value, i) => [String(i + 1), value])),
      accentContrast: toHex(foreground),
      accentSurface: surface,
      accentIndicator: hex[8],
      accentTrack: hex[8]
    },
    checks
  };
}

/** A brand colour as light as it can be (keeping its hue and chroma) with `foreground` text on it at 4.5:1, or null. */
function suggestBrand(brand) {
  const { l, c, h } = rgbToOklch(brand);
  for (let delta = 0.01; delta < 0.5; delta += 0.01) {
    for (const candidateL of [l - delta, l + delta]) {
      if (candidateL <= 0 || candidateL >= 1) continue;
      const candidate = step(candidateL, c, h);
      if (contrast(WHITE, candidate) >= 4.5 || contrast(step(0.21, Math.min(0.02, c * 0.15), h), candidate) >= 4.5) return toHex(candidate);
    }
  }
  return null;
}

/** Both modes: { brand, light, dark, suggestion }. light/dark are { colors, palette, checks }. */
function buildTheme(input, backgrounds = BACKGROUND) {
  const brand = parseColor(input);
  if (!brand) throw new Error(`Not a colour: ${input}. Use a hex colour such as "#6d28d9", or rgb() or oklch().`);
  const light = palette(brand, "light", backgrounds.light);
  const dark = palette(brand, "dark", backgrounds.dark);
  const failsOnBrand = [light, dark].some((mode) => mode.checks[0].ratio < 4.5);
  return { brand: toHex(brand), light, dark, suggestion: failsOnBrand ? suggestBrand(brand) : null };
}

/* What `tokens` changes from `base`, as a nested object of only the differing leaves. */
function difference(tokens, base) {
  const out = {};
  for (const [key, value] of Object.entries(tokens)) {
    const was = base ? base[key] : undefined;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const inner = difference(value, was && typeof was === "object" ? was : {});
      if (Object.keys(inner).length > 0) out[key] = inner;
    } else if (value !== was) {
      out[key] = value;
    }
  }
  return out;
}

/**
 * Full light and dark token sets from the project's ui-core runtime, and what each changes from ui-core's default
 * (light) tokens: that difference is what ThemeProvider's `tokens` needs, since it merges onto the default.
 */
function resolveTokens(theme, runtime) {
  const strip = ({ colors, palette: accent }) => ({ colors, palette: accent });
  const light = runtime.createThemeTokens(strip(theme.light), { mode: "light" });
  const dark = runtime.createThemeTokens(strip(theme.dark), { mode: "dark" });
  const defaults = runtime.createThemeTokens({}, { mode: "light" });
  return { light, dark, lightPatch: difference(light, defaults), darkPatch: difference(dark, defaults) };
}

function cssVariables(text) {
  const vars = new Map();
  for (const match of text.matchAll(/^\s*(--[\w-]+):\s*(.+?);\s*$/gm)) vars.set(match[1], match[2]);
  return vars;
}

/** The theme as CSS: light on `:root` (only what differs from the default), dark under `darkSelector` (what differs from light). */
function themeCss(theme, runtime, { command, darkSelector = '[data-theme="dark"]', version } = {}) {
  const { light, dark } = resolveTokens(theme, runtime);
  const defaults = cssVariables(runtime.themeToCss(runtime.createThemeTokens({}, { mode: "light" })));
  const lightVars = cssVariables(runtime.themeToCss(light));
  const darkVars = cssVariables(runtime.themeToCss(dark));
  const block = (selector, vars, against) => {
    const lines = [...vars].filter(([name, value]) => against.get(name) !== value).map(([name, value]) => `  ${name}: ${value};`);
    return `${selector} {\n${lines.join("\n")}\n}\n`;
  };
  return [
    `/* Generated by \`${command}\`${version ? ` with @editora/ui-core ${version}` : ""}. Run it again to change the brand. */`,
    "",
    block(":root", lightVars, defaults),
    `/* Dark: put data-theme="dark" on <html> (or change the selector with --dark-selector). */`,
    block(darkSelector, darkVars, lightVars)
  ].join("\n");
}

/** The theme as a module for ThemeProvider: `lightTheme` and `darkTheme`, each a tokens patch. */
function themeModule(theme, runtime, { command, version, typescript }) {
  const { lightPatch, darkPatch } = resolveTokens(theme, runtime);
  const json = (value) => JSON.stringify(value, null, 2).replace(/"([A-Za-z_$][\w$]*)":/g, "$1:").replace(/"/g, "'");
  return [
    `// Generated by \`${command}\`${version ? ` with @editora/ui-core ${version}` : ""}. Run it again to change the brand.`,
    "//",
    "//   <ThemeProvider tokens={dark ? darkTheme : lightTheme}>",
    "//",
    "// Each is what the theme changes from Editora's default (light) tokens, which ThemeProvider merges it onto.",
    "",
    `export const lightTheme = ${json(lightPatch)}${typescript ? " as const" : ""};`,
    "",
    `export const darkTheme = ${json(darkPatch)}${typescript ? " as const" : ""};`,
    ""
  ].join("\n");
}

module.exports = { buildTheme, resolveTokens, themeCss, themeModule, difference, BACKGROUND };
