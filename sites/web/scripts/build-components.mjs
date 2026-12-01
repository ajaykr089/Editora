// Builds src/data/components.generated.json, the data behind /components, from sources that are
// checked rather than guessed:
//   - the component list: the installed @editora/ui-react's entry points (what users install)
//   - descriptions and guide pages: the docs site's own Markdown in this repo
//   - the API page: the generated docs/ui-react/api/<slug>.md
//   - Storybook: the published Storybook's index.json (real story ids)
//   - the CLI name: the CLI's own catalogue (`editora list`)
// Run `npm run build:components` after a ui-react upgrade; the output is committed so builds need no network.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const site = fileURLToPath(new URL("..", import.meta.url));
const repo = join(site, "../..");
const docsDir = join(repo, "examples/editora-docs/docs/ui-react");
const STORYBOOK = "https://editora-ecosystem-storybook.netlify.app";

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

// Real Storybook ids, by story title ("UI/Button").
const sb = await fetch(`${STORYBOOK}/index.json`, {
  signal: AbortSignal.timeout(15000),
}).then((r) => r.json());
const storyByTitle = new Map();
for (const entry of Object.values(sb.entries)) {
  const prev = storyByTitle.get(entry.title);
  // Prefer the component's docs page, else its first story.
  if (!prev || (entry.type === "docs" && prev.type !== "docs"))
    storyByTitle.set(entry.title, entry);
}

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
    /box|flex|grid|container|section|layout|card|separator|aspect|scroll|panel|masonry|collapsible|accordion|carousel/,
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
  const story = storyByTitle.get(`UI/${name}`) ?? null;
  // Names the CLI lists elsewhere in its catalogue, or under another name.
  const alias = { Card: "card", Toast: "ui-toast" }[name];
  const cli = alias ?? (cliNames.has(slug) ? slug : null);
  if (!cli) warnings.push(`${name}: not in the CLI catalogue as "${slug}"`);
  if (!story) warnings.push(`${name}: no Storybook entry titled UI/${name}`);
  components.push({
    name,
    slug,
    group: groupOf(slug),
    description,
    docs: guide ?? api,
    api,
    storybook: story
      ? `/?path=/${story.type === "docs" ? "docs" : "story"}/${story.id}`
      : null,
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
