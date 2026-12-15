const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cli = require("../bin/editora.js");
const { parseColor, contrast, toHex, alphaOver } = require("../lib/color.js");
const { buildTheme, difference } = require("../lib/theme.js");

const hex = (value) => parseColor(value);

test("colours: parsing, hex, contrast", () => {
  assert.deepEqual(parseColor("#fff"), { r: 1, g: 1, b: 1 });
  assert.equal(toHex(parseColor("6d28d9")), "#6d28d9");
  assert.equal(toHex(parseColor("rgb(109, 40, 217)")), "#6d28d9");
  assert.equal(toHex(parseColor("rgb(109 40 217)")), "#6d28d9");
  assert.equal(toHex(parseColor("oklch(0.4914 0.2412 292.6)")), "#6d28d9");
  assert.equal(parseColor("violet-ish"), null);
  assert.equal(contrast(hex("#ffffff"), hex("#000000")).toFixed(0), "21");
  assert.equal(contrast(hex("#777777"), hex("#ffffff")).toFixed(2), "4.48");
});

test("an alpha step drawn over the page is the solid step", () => {
  const page = hex("#ffffff");
  const solid = hex("#c1b4f9");
  const { rgb, alpha } = alphaOver(solid, page);
  for (const key of ["r", "g", "b"]) assert.ok(Math.abs(page[key] + (rgb[key] - page[key]) * alpha - solid[key]) < 1 / 255);
});

test("the palette: step 9 is the brand, step 11 reads on the page, text on the brand picks white or dark", () => {
  for (const brand of ["#6d28d9", "#ffc53d", "#0d9488", "#e5484d", "#64748b"]) {
    const theme = buildTheme(brand);
    for (const mode of ["light", "dark"]) {
      const { palette, colors, checks } = theme[mode];
      assert.equal(palette.accent["9"], brand, `${brand} ${mode}: step 9`);
      assert.equal(Object.keys(palette.accent).length, 12);
      assert.equal(Object.keys(palette.accentAlpha).length, 12);
      const page = mode === "light" ? "#ffffff" : "#111111";
      assert.ok(contrast(hex(palette.accent["11"]), hex(page)) >= 4.5, `${brand} ${mode}: accent text`);
      assert.equal(colors.primary, brand);
      assert.equal(colors.foregroundOnPrimary, palette.accentContrast);
      assert.equal(checks.length, 3);
    }
  }
  assert.equal(buildTheme("#6d28d9").light.colors.foregroundOnPrimary, "#ffffff");
  assert.notEqual(buildTheme("#ffc53d").light.colors.foregroundOnPrimary, "#ffffff", "dark text on amber");
  assert.notEqual(buildTheme("#e5484d").light.colors.foregroundOnPrimary, "#ffffff", "white on this red is 3.9:1");
});

test("a brand that is faint on the page moves the focus ring to the accent text colour", () => {
  const amber = buildTheme("#ffc53d").light;
  const check = amber.checks.find((item) => item.id === "brand-on-page");
  assert.ok(check.ratio < 3);
  assert.match(check.note, /focus rings use the accent text colour/);
  assert.equal(amber.colors.focusRing, amber.palette.accent["11"]);
  assert.equal(buildTheme("#6d28d9").light.colors.focusRing, "#6d28d9");
});

test("no text colour reads on the brand: a nearby brand colour that works is suggested", () => {
  const theme = buildTheme("#7a7a7a");
  assert.ok(theme.light.checks[0].ratio < 4.5);
  assert.ok(theme.suggestion);
  const suggested = buildTheme(theme.suggestion);
  assert.ok(suggested.light.checks[0].ratio >= 4.5);
  assert.equal(buildTheme("#6d28d9").suggestion, null);
  assert.throws(() => buildTheme("nope"), /Not a colour: nope/);
});

test("difference keeps only the changed leaves", () => {
  assert.deepEqual(difference({ a: 1, b: { c: 2, d: 3 }, e: { f: 4 } }, { a: 1, b: { c: 2, d: 0 }, e: { f: 4 } }), { b: { d: 3 } });
});

// A stand-in for @editora/ui-core/runtime: enough of createThemeTokens and themeToCss to see what the CLI writes.
const FAKE_RUNTIME = `
const base = (mode) => ({ colors: { primary: '#ffc53d', background: mode === 'dark' ? '#111111' : '#ffffff' }, palette: {}, radius: '4px' });
exports.createThemeTokens = (o = {}, { mode = 'light' } = {}) => {
  const b = base(mode);
  return { ...b, colors: { ...b.colors, ...(o.colors || {}) }, palette: { ...b.palette, ...(o.palette || {}) } };
};
exports.themeToCss = (t, selector = ':root') => {
  const lines = [['--ui-color-primary', t.colors.primary], ['--ui-color-background', t.colors.background], ...Object.entries((t.palette && t.palette.accent) || {}).map(([k, v]) => ['--accent-' + k, v])];
  return selector + ' {\\n' + lines.map(([k, v]) => '  ' + k + ': ' + v + ';').join('\\n') + '\\n}\\n';
};
`;

function project(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editora-theme-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), typeof content === "string" ? content : JSON.stringify(content));
  }
  return dir;
}

const withUiCore = (extra = {}) => ({
  "node_modules/@editora/ui-core/package.json": { name: "@editora/ui-core", version: "0.12.3", exports: { "./runtime": { require: "./runtime.cjs" } } },
  "node_modules/@editora/ui-core/runtime.cjs": FAKE_RUNTIME,
  ...extra
});

function run(dir, argv) {
  const lines = [];
  const status = cli.run(argv, { cwd: dir, env: {}, log: (text = "") => lines.push(String(text)), error: (text = "") => lines.push(String(text)) });
  return { status, output: lines.join("\n") };
}

test("editora theme: a React app gets a tokens module for ThemeProvider", (t) => {
  const dir = project(t, withUiCore({ "package.json": { name: "app", dependencies: { "@editora/ui-react": "^0.11.0" } }, "tsconfig.json": "{}", "src/main.tsx": "" }));
  const { status, output } = run(dir, ["theme", "--brand", "6d28d9"]);
  assert.equal(status, 0, output);
  assert.match(output, /✔ Text on the brand colour \(buttons, badges\) +7\.10:1 \(needs 4\.5:1\)/);
  assert.match(output, /! Brand colour against the page \(focus rings, checkboxes\) +2\.66:1/);
  assert.match(output, /Wrote src\/editora-theme\.ts/);
  assert.match(output, /import \{ lightTheme, darkTheme \} from '\.\/editora-theme';/);
  const text = fs.readFileSync(path.join(dir, "src/editora-theme.ts"), "utf8");
  assert.match(text, /^\/\/ Generated by `npx @editora\/cli theme --brand 6d28d9` with @editora\/ui-core 0\.12\.3\./);
  assert.match(text, /export const lightTheme = \{\n {2}colors: \{\n {4}primary: '#6d28d9',/);
  assert.match(text, /export const darkTheme = \{[\s\S]*background: '#111111'[\s\S]*\} as const;/);
  assert.doesNotMatch(text.slice(0, text.indexOf("darkTheme")), /background/, "the light theme only changes what differs");

  // Its own file is replaced by a second run; a file it did not write is not.
  assert.equal(run(dir, ["theme", "--brand", "0d9488"]).status, 0);
  assert.match(fs.readFileSync(path.join(dir, "src/editora-theme.ts"), "utf8"), /primary: '#0d9488'/);
  fs.writeFileSync(path.join(dir, "src/mine.ts"), "export const x = 1;\n");
  const refused = run(dir, ["theme", "--brand", "0d9488", "--out", "src/mine.ts"]);
  assert.equal(refused.status, 1);
  assert.match(refused.output, /src\/mine\.ts exists and was not made by editora theme/);
});

test("editora theme --format css: light on :root, dark under the dark selector", (t) => {
  const dir = project(t, withUiCore({ "package.json": { name: "app", dependencies: { "@editora/ui-core": "^0.12.0" }, devDependencies: { vite: "^6.0.0" } }, "src/main.ts": "" }));
  const { status, output } = run(dir, ["theme", "--brand", "#0d9488", "--dark-selector", ".dark"]);
  assert.equal(status, 0, output);
  assert.match(output, /Wrote src\/editora-theme\.css/);
  assert.match(output, /Import it once, after the Editora styles, in src\/main\.ts:\n\n {2}import '\.\/editora-theme\.css';/);
  const css = fs.readFileSync(path.join(dir, "src/editora-theme.css"), "utf8");
  assert.match(css, /:root \{\n {2}--ui-color-primary: #0d9488;/);
  assert.match(css, /\.dark \{\n[\s\S]*--ui-color-background: #111111;/);
  assert.doesNotMatch(css.slice(css.indexOf(".dark {")), /--ui-color-primary:/, "the dark block only holds what differs from light");
});

test("editora theme: --dry-run writes nothing; --check fails on contrast; without ui-core it says what to install", (t) => {
  const dir = project(t, withUiCore({ "package.json": { name: "app", dependencies: { "@editora/ui-react": "*" } } }));
  const dry = run(dir, ["theme", "--brand", "6d28d9", "--dry-run"]);
  assert.match(dry.output, /Would write editora-theme\.js:\n\n\/\/ Generated by/);
  assert.equal(fs.existsSync(path.join(dir, "editora-theme.js")) || fs.existsSync(path.join(dir, "src/editora-theme.js")), false);

  const grey = run(dir, ["theme", "--brand", "7a7a7a", "--check", "--dry-run"]);
  assert.equal(grey.status, 1);
  assert.match(grey.output, /no text colour reads on #7a7a7a at 4\.5:1\. #747474 is the nearest that does/);
  assert.match(grey.output, /Contrast falls short for: light: Text on the brand colour/);

  const bare = project(t, { "package.json": { name: "app" } });
  const missing = run(bare, ["theme", "--brand", "6d28d9"]);
  assert.equal(missing.status, 1);
  assert.match(missing.output, /needs @editora\/ui-core in the project/);
  const json = run(bare, ["theme", "--brand", "6d28d9", "--json"]);
  assert.equal(json.status, 0);
  assert.equal(JSON.parse(json.output).light.colors.primary, "#6d28d9");

  assert.match(run(bare, ["theme"]).output, /Name the brand colour/);
});
