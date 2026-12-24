// Builds src/data/components.generated.json, the data behind /components, from sources that are
// checked rather than guessed:
//   - the component list: the installed @editora/ui-react's entry points (what users install)
//   - descriptions and guide pages: the docs site's own Markdown in this repo
//   - the API page: the generated docs/ui-react/api/<slug>.md
//   - Storybook: the story titles in .storybook/stories (ids as Storybook makes them)
//   - the CLI name: the CLI's own catalogue (`editora list`)
// Run `npm run build:components` after a ui-react upgrade or new stories; the output is committed.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const site = fileURLToPath(new URL("..", import.meta.url));
const repo = join(site, "../..");
const docsDir = join(repo, "examples/editora-docs/docs/ui-react");

const pkg = JSON.parse(
  readFileSync(
    join(site, "node_modules/@editora/ui-react/package.json"),
    "utf8",
  ),
);
// "Headless" is the hooks entry, not a component.
const names = Object.keys(pkg.exports)
  .filter((k) => /^\.\/[A-Z]/.test(k) && k !== "./Headless")
  .map((k) => k.slice(2));

const kebab = (name) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .toLowerCase();

function frontMatter(file) {
  const text = readFileSync(file, "utf8");
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  const out = {};
  if (!m) return out;
  for (const line of m[1].split("\n")) {
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (kv) out[kv[1]] = kv[2].replace(/^["']|["']$/g, "").trim();
  }
  return out;
}

// The CLI's catalogue of ui-react names.
const cliList = execFileSync(
  "node",
  [join(repo, "packages/cli/bin/editora.js"), "list"],
  { encoding: "utf8" },
);
const cliSection =
  cliList.split(/^UI components[^\n]*\n/m)[1]?.split(/\n\n/)[0] ?? "";
const cliNames = new Set(cliSection.split(/\s+/).filter(Boolean));

// Storybook ids from the stories in this repository (what the next Storybook deploy publishes), not from
// the deployed index, which can be older. Storybook makes an id from a story title by lower-casing it and
// turning every run of other characters into one hyphen; autodocs gives each story file a "--docs" page.
const storiesDir = join(repo, ".storybook/stories");
const storyTitles = new Set();
for (const file of readdirSync(storiesDir)) {
  if (!/\.stories\.(t|j)sx?$/.test(file)) continue;
  const src = readFileSync(join(storiesDir, file), "utf8");
  // The CSF title: the first `title: '...'` with a slash in it (the meta, not a story's own props).
  const m = /\btitle:\s*['"`]([^'"`]*\/[^'"`]*)['"`]/.exec(src);
  if (m) storyTitles.add(m[1]);
}
const storyId = (title) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
// Components documented inside a shared story file.
const sharedStory = {
  DatePicker: "UI/Date Time Pickers",
  DateRangePicker: "UI/Date Time Pickers",
  DateRangeTimePicker: "UI/Date Time Pickers",
  DateTimePicker: "UI/Date Time Pickers",
  TimePicker: "UI/Date Time Pickers",
  DateField: "UI/DateTimeField",
  Col: "UI/Row",
};
function storyFor(name) {
  const title = sharedStory[name] ?? [...storyTitles].find((t) => norm(t.split("/").pop()) === norm(name));
  return title && storyTitles.has(title) ? `/?path=/docs/${storyId(title)}--docs` : null;
}

// Descriptions for components whose docs have no guide page.
const extraDescriptions = JSON.parse(readFileSync(join(site, "scripts/component-descriptions.json"), "utf8"));

// Grouping for the gallery. Order matters: the first match wins.
const groups = [
  ["Dates and time", /date|time|calendar|gantt/],
  [
    "Overlays",
    /dialog|drawer|popover|tooltip|hover-card|context-menu|^menu$|dropdown|command|selection-popup|floating-toolbar/,
  ],
  [
    "Navigation",
    /nav|breadcrumb|tabs|pagination|sidebar|menubar|stepper|wizard|anchor|app-header|page-header|toolbar|quick-actions/,
  ],
  [
    "Forms",
    /input|field|select|checkbox|radio|switch|slider|textarea|^form$|pin|tags|color|rating|combobox|listbox|transfer|upload|label|toggle|button|inline-edit|question/,
  ],
  [
    "Data display",
    /table|data-|tree|timeline|chart|stat|metric|badge|avatar|kbd|code|item|record|marker|meter|progress|attachment|bubble|message|trace|text|heading|prose|icon|shortcut|collection/,
  ],
  ["Feedback", /alert|toast|skeleton|empty|spinner|announcer/],
  [
    "Layout",
    /box|flex|grid|container|section|layout|card|separator|aspect|scroll|panel|masonry|collapsible|accordion|carousel|^row$|^col$/,
  ],
  ["Motion", /animated|marquee|orbiter|spinning|ticker|dock|beam/],
];
const groupOf = (slug) =>
  groups.find(([, re]) => re.test(slug))?.[0] ?? "Utilities";

const components = [];
const warnings = [];
for (const name of names) {
  const slug = kebab(name);
  let guide = null;
  let description = "";
  for (const section of ["form-inputs", "interactive"]) {
    const file = join(docsDir, section, `${slug}.md`);
    if (existsSync(file)) {
      guide = `/docs/ui-react/${section}/${slug}`;
      description = frontMatter(file).description || "";
      break;
    }
  }
  const api =
    existsSync(join(docsDir, "api", `${slug}.md`)) ||
    existsSync(join(docsDir, "api", `${slug}.mdx`))
      ? `/docs/ui-react/api/${slug}`
      : null;
  const storybook = storyFor(name);
  // Names the CLI lists elsewhere in its catalogue, or under another name.
  const alias = { Card: "card", Toast: "ui-toast" }[name];
  const cli = alias ?? (cliNames.has(slug) ? slug : null);
  if (!cli) warnings.push(`${name}: not in the CLI catalogue as "${slug}"`);
  if (!storybook) warnings.push(`${name}: no story in .storybook/stories`);
  if (!description && extraDescriptions[name]) description = extraDescriptions[name];
  if (!description) warnings.push(`${name}: no description (add one to scripts/component-descriptions.json)`);
  components.push({
    name,
    slug,
    group: groupOf(slug),
    description,
    docs: guide ?? api,
    api,
    storybook,
    cli,
  });
}

components.sort((a, b) => a.name.localeCompare(b.name, "en"));
const out = {
  note: "Generated by scripts/build-components.mjs. Do not edit by hand.",
  uiReactVersion: pkg.version,
  count: components.length,
  components,
};
writeFileSync(
  join(site, "src/data/components.generated.json"),
  `${JSON.stringify(out, null, 2)}\n`,
);
console.log(`${components.length} components (ui-react ${pkg.version})`);
for (const w of warnings) console.log(`  note: ${w}`);
