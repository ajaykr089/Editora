// Files for AI assistants and agents, written after the pre-render from the same data the pages use:
//   /llms.txt       a short map of the project (llmstxt.org format)
//   /llms-full.txt  the same plus the FAQ, install steps, presets and every component
//   /<page>.md      a Markdown version of each page, linked from the page's <head>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const client = join(root, "dist/client");
const server = await import(
  pathToFileURL(join(root, "dist/server/entry-server.js")).href
);
const {
  routes,
  faqs,
  markdownFaqs,
  reactNativeFaqs,
  exampleApp,
  guides,
  fillGuide,
  componentsData,
  SITE_URL,
  DOCS_URL,
  STORYBOOK_URL,
  GITHUB_URL,
  showcaseTabs,
} = server;
const meta = JSON.parse(
  /<script type="application\/json" id="site-meta">([^<]*)<\/script>/.exec(
    readFileSync(join(client, "index.html"), "utf8"),
  )[1],
);

const docs = (p) => `${DOCS_URL}/docs/${p}`;
const page = (path) => routes.find((r) => r.path === path);
const mdUrl = (path) =>
  `${SITE_URL}/${path === "/" ? "index" : path.slice(1)}.md`;
const faqList = faqs(meta.editorKb);

const install = `\`\`\`bash
npm i @editora/react @editora/plugins @editora/themes
\`\`\`

\`\`\`tsx
import { EditoraEditor } from "@editora/react";
import { BoldPlugin, ItalicPlugin, LinkPlugin, ListPlugin, HistoryPlugin } from "@editora/plugins/lite";
import "@editora/themes/themes/default.css";
import "@editora/plugins/styles.css";

const plugins = [BoldPlugin(), ItalicPlugin(), LinkPlugin(), ListPlugin(), HistoryPlugin()];

export function Editor() {
  return <EditoraEditor plugins={plugins} defaultValue="<p>Hello</p>" />;
}
\`\`\`

Or let the CLI install it and print the code: \`npx @editora/cli add editor\`.`;

const presets = meta.presets
  ? `| Preset | Plugins | Gzipped size (editor, plugins, styles; not React) |
| --- | --- | --- |
| Essentials | ${meta.presets.essentials.count} | ${meta.presets.essentials.kb} KB |
| Lite (\`@editora/plugins/lite\`) | ${meta.presets.lite.count} | ${meta.presets.lite.kb} KB |
| Everything (\`@editora/plugins\`, without collaboration) | ${meta.presets.full.count} | ${meta.presets.full.kb} KB |`
  : "";

const faqMd = faqList
  .map(
    (f) =>
      `### ${f.q}\n\n${f.a}${f.link ? ` [${f.link.label}](${f.link.href.startsWith("/") ? SITE_URL + f.link.href : f.link.href})` : ""}`,
  )
  .join("\n\n");

const groups = [...new Set(componentsData.components.map((c) => c.group))];
const componentsMd = groups
  .map(
    (g) =>
      `### ${g}\n\n${componentsData.components
        .filter((c) => c.group === g)
        .map(
          (c) =>
            `- **${c.name}**${c.description ? `: ${c.description}` : ""}${c.docs ? ` [Docs](${DOCS_URL}${c.docs})` : ""}${c.storybook ? ` [Storybook](${STORYBOOK_URL}${c.storybook})` : ""}${c.cli ? ` Add: \`npx @editora/cli add ${c.cli}\`` : ""}`,
        )
        .join("\n")}`,
  )
  .join("\n\n");

// --- Markdown pages ---------------------------------------------------------------------------------
const pages = {
  "/": `# ${page("/").title}

> ${page("/").description}

Editora is a framework-agnostic rich text (WYSIWYG) editor with 60 plugins, and a UI kit of ${componentsData.count} React components (each also a web component) built on the same design tokens. Everything is MIT licensed.

## Install

${install}

## What is here

- [Components](${SITE_URL}/components/): every UI component, with live examples. ([Markdown](${mdUrl("/components")}))
- [Blocks](${SITE_URL}/blocks/): page sections and admin templates to copy. ([Markdown](${mdUrl("/blocks")}))
- [Editor playground](${SITE_URL}/editor/): the editor with three plugin presets and their sizes. ([Markdown](${mdUrl("/editor")}))
- [WYSIWYG Markdown editor](${SITE_URL}/markdown/): write Markdown online with a live preview and download the .md file. ([Markdown](${mdUrl("/markdown")}))
- [React Native](${SITE_URL}/react-native/): packages for iOS and Android apps, with Expo. ([Markdown](${mdUrl("/react-native")}))
- [Theme builder](${SITE_URL}/themes/): light and dark themes with contrast checks. ([Markdown](${mdUrl("/themes")}))
- [Documentation](${docs("intro")}), [Storybook](${STORYBOOK_URL}), [GitHub](${GITHUB_URL}).

## Questions

${faqMd}
`,
  "/components": `# ${page("/components").title}

> ${page("/components").description}

Install the package (\`npm i @editora/ui-react\`) and import a component by name, for example \`import { Button } from "@editora/ui-react"\`, or copy its source into your project with \`npx @editora/cli add <name> --copy\`. The same components are web components in \`@editora/ui-core\` (\`<ui-button>\`).

## All ${componentsData.count} components

${componentsMd}
`,
  "/blocks": `# ${page("/blocks").title}

> ${page("/blocks").description}

Blocks are page sections built only from @editora/ui-react components. The CLI copies a block's source into your project: \`npx @editora/cli add block-login --copy\`.

${showcaseTabs.map((t) => `- **${t.label}** (\`${t.block}\`): uses ${t.uses}. \`npx @editora/cli add ${t.block} --copy\``).join("\n")}
- Also: block-signup, block-team, block-pricing, block-checkout, block-chat, block-faq, block-empty-state, block-not-found, block-app-shell.

Admin templates: Larkspur (React) and Copperline (plain HTML with web components), in [examples/admin-templates](${GITHUB_URL}/tree/main/examples/admin-templates).
`,
  "/editor": `# ${page("/editor").title}

> ${page("/editor").description}

${presets}

Every entry point tree-shakes, so a bundle carries only the plugins it imports.

${install}

[Plugin catalogue](${docs("packages/plugins")})
`,
  "/markdown": `# ${page("/markdown").title}

> ${page("/markdown").description}

Runs in the browser; documents are kept in the browser's own storage and are not uploaded. Opens .md and text files (UTF-8, up to 2 MB). Exports the Markdown exactly as written, a self-contained HTML page, or a PDF through the print dialog.

The same editor for React, with a controlled Markdown value:

\`\`\`tsx
import { MarkdownEditor } from "@editora/markdown-editor";
import "@editora/themes/themes/default.css";
import "@editora/light-code-editor/light-code-editor.css";

<MarkdownEditor value={text} onChange={setText} height={560} />
\`\`\`

[Markdown editor documentation](${docs("packages/markdown-editor")})

## Questions

${markdownFaqs.map((f) => `### ${f.q}\n\n${f.a}`).join("\n\n")}
`,
  "/react-native": `# ${page("/react-native").title}

> ${page("/react-native").description}

Fifteen packages for React Native 0.76 or later and Expo, on iOS and Android. They work in Expo Go, and npm installs what one needs from another. The editor, viewer, AI review and documents packages read and write HTML, the same as the Editora editor on the web.

- [\`@editora/react-native\`](${docs("react-native/editor")}): the editor: \`useEditora()\`, \`<EditoraView />\` and \`<EditoraToolbar />\` (needs react-native-webview; the text area is a WebView, the bars are native).
- [\`@editora/react-native-viewer\`](${docs("react-native/viewer")}): \`<EditoraContent html={html} />\` shows rich text as native text and views, without a WebView.
- [\`@editora/react-native-ai-review\`](${docs("react-native/ai-review")}): \`<AIReviewModal />\` lets people accept or reject each change of an AI rewrite.
- [\`@editora/react-native-markdown\`](${docs("react-native/markdown")}): \`<Markdown text={text} streaming={!done} />\` shows Markdown and streaming AI answers as native text.
- [\`@editora/react-native-composer\`](${docs("react-native/composer")}): \`<Composer onSend={send} />\` is the message box of a chat, with mentions, commands, files, voice notes, drafts and a stop button.
- [\`@editora/react-native-drafts\`](${docs("react-native/drafts")}): \`createDrafts\` and \`useDraft\` keep what people write; \`createOutbox\` sends requests and uploads when there is a connection.
- [\`@editora/react-native-documents\`](${docs("react-native/documents")}): \`exportPdf\`, \`exportWord\`, \`exportMarkdown\` and \`importDocument\`; \`/expo\` has \`shareDocument\` and \`pickDocument\` (needs expo-file-system and expo-sharing).
- [\`@editora/react-native-ui\`](${docs("react-native/ui")}): 24 components in a \`<UIProvider>\`.
- [\`@editora/react-native-sortable\`](${docs("react-native/sortable")}): \`<SortableList />\` and \`<SortableBoard />\` are lists, grids, tags and boards that people put in order by hand.
- [\`@editora/react-native-charts\`](${docs("react-native/charts")}): \`<Chart />\`, \`<Gauge />\`, \`<Heatmap />\`, \`<CalendarHeatmap />\` and \`<Sparkline />\` (needs react-native-svg).
- [\`@editora/react-native-data-grid\`](${docs("react-native/data-grid")}): \`<DataGrid columns={columns} rows={rows} />\`: pinned columns, sort, filters, groups, totals, editing, and CSV and Excel files.
- [\`@editora/react-native-workflow\`](${docs("react-native/workflow")}): \`<WorkflowEditor />\` to build workflows by hand and \`<WorkflowRunView />\` to follow their runs, with the same data as \`@editora/workflow\`.
- [\`@editora/react-native-forms\`](${docs("react-native/forms")}): \`<Form form={form} onSubmit={send} />\` shows a form described in JSON as native screens; \`checkAnswers(form, body)\` from \`/engine\` checks the answers on a server.
- [\`@editora/react-native-signature\`](${docs("react-native/signature")}): \`<SignaturePad />\` and \`<Signature />\`, with PNG and SVG export (needs react-native-svg).
- [\`@editora/react-native-document-preview\`](${docs("react-native/document-preview")}): \`<DocumentPreview source={file} />\` shows PDF, Word, Markdown, HTML, CSV, code, text and pictures, with search and zoom (needs react-native-webview).
- [\`@editora/react-native-icons\`](${docs("react-native/icons")}): 504 icons, for example \`import { BellIcon } from "@editora/react-native-icons/icons/bell"\` (needs react-native-svg).

[Build a notes app with them](${docs("react-native/build-a-notes-app")}), or try the [example app](${SITE_URL}/react-native/example-app/) ([Markdown](${mdUrl("/react-native/example-app")})).

## Questions

${reactNativeFaqs.map((f) => `### ${f.q}\n\n${f.a}`).join("\n\n")}
`,
  "/react-native/example-app": `# ${page("/react-native/example-app").title}

> ${page("/react-native/example-app").description}

Sitebook is an app for people who service heating, water and alarms, made with 15 Editora packages, Expo SDK 58 and Expo Router. It has sample data only: no account and no server. The code is MIT licensed.

${exampleApp.exampleParts.map((p) => `- ${p.title}: ${p.body} (${p.packages.map((n) => `[${n}](${exampleApp.packageDocs(n)})`).join(", ")})`).join("\n")}

## Run it

It runs in Expo Go for SDK 58 and needs Node 22.13 or later.

\`\`\`sh
${exampleApp.exampleRun}
\`\`\`

- [Android build](${exampleApp.androidApp.url}), version ${exampleApp.androidApp.version}, ${exampleApp.androidApp.size}, for ${exampleApp.androidApp.needs}, 64-bit
- [Code](${exampleApp.exampleCode})
- [What it showed about the packages](${exampleApp.exampleFindings})
`,
  "/themes": `# ${page("/themes").title}

> ${page("/themes").description}

Themes are CSS variables (\`--ui-color-*\`, \`--ui-radius\`, fonts) that every Editora component reads. The builder outputs CSS, a React \`ThemeProvider\` setup, a Tailwind setup, or its settings as JSON, and checks text and control contrast against WCAG AA in light and dark.

[Theming guide](${docs("guide/theming")})
`,
  "/guides": `# ${page("/guides").title}

> ${page("/guides").description}

${guides.map((g) => `- [${g.title}](${mdUrl(`/guides/${g.slug}`)}): ${g.description}`).join("\n")}
`,
  ...Object.fromEntries(
    guides.map((g) => [
      `/guides/${g.slug}`,
      `# ${g.title}\n\n> ${g.description}\n\nUpdated ${g.updated}.\n\n${fillGuide(
        readFileSync(join(root, `src/guides/${g.slug}.md`), "utf8"),
        meta.presets,
      ).replaceAll("](/", `](${SITE_URL}/`)}`,
    ]),
  ),
  "/about": `# ${page("/about").title}

> ${page("/about").description}

- Built by one maintainer, [ajaykr089 on GitHub](https://github.com/ajaykr089). The source is at [GitHub](${GITHUB_URL}).
- Free under the MIT license. Paid for by paid help, sponsors and ads on some pages of editorakit.dev.
- The address to write to is on the [about page](${SITE_URL}/about/).
`,
  "/support": `# ${page("/support").title}

> ${page("/support").description}

- Questions: [GitHub Discussions](${GITHUB_URL}/discussions). Bugs: [GitHub issues](${GITHUB_URL}/issues). Both are free.
- Security problems: [report them privately](${GITHUB_URL}/security/advisories/new).
- Paid help (integration, migration, custom plugins and components, priority support) is quoted per job. The [support page](${SITE_URL}/support/) has the address to write to.
`,
  "/privacy": `# ${page("/privacy").title}

> ${page("/privacy").description}

- Google Analytics loads only after the visitor accepts. Declining, or sending the Global Privacy Control signal, keeps it off.
- Cloudflare Web Analytics counts page views on every visit, without cookies.
- editorakit.dev uses Google AdSense, with a consent message in the EEA, the UK and Switzerland. The tools, the support, about and privacy pages and the docs carry no ads.
- The full text is on the [privacy page](${SITE_URL}/privacy/).
`,
};
for (const [path, md] of Object.entries(pages)) {
  const file = join(client, `${path === "/" ? "index" : path.slice(1)}.md`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, md);
}

// --- llms.txt ---------------------------------------------------------------------------------------
const llms = `# Editora

> Free, MIT-licensed rich text (WYSIWYG) editor and React UI kit: a framework-agnostic editor with 60 plugins, and ${componentsData.count} React components that are also web components. Typed, tree-shakable and server-render safe.

Use \`@editora/react\` for the React editor, \`@editora/plugins\` (or \`@editora/plugins/lite\`) for its plugins, and \`@editora/ui-react\` for UI components. Import only what you use; every entry point tree-shakes. Plugins are functions: \`BoldPlugin()\`, not \`bold\`.

## Pages

- [Home](${mdUrl("/")}): what Editora is, install, questions and answers
- [Components](${mdUrl("/components")}): all ${componentsData.count} components with docs links and CLI names
- [Blocks](${mdUrl("/blocks")}): page sections and admin templates to copy
- [Editor playground](${mdUrl("/editor")}): plugin presets with measured sizes
- [Markdown editor](${mdUrl("/markdown")}): free online WYSIWYG Markdown editor with .md, HTML and PDF export
- [React Native](${mdUrl("/react-native")}): rich text editor and viewer, streaming Markdown, chat message box, offline sending, AI review, PDF and Word files, drag and drop, charts, UI kit and icons for React Native and Expo
- [React Native example app](${mdUrl("/react-native/example-app")}): Sitebook, an open-source Expo app made with 15 of the packages
- [Theme builder](${mdUrl("/themes")}): how themes work
- [Support](${mdUrl("/support")}): free help and paid work
- [About](${mdUrl("/about")}): who makes Editora and how to reach them

## Guides

${guides.map((g) => `- [${g.title}](${mdUrl(`/guides/${g.slug}`)}): ${g.description}`).join("\n")}

## Docs

- [Quick start](${docs("getting-started/quick-start")})
- [Installation](${docs("getting-started/installation")})
- [Plugins](${docs("packages/plugins")})
- [React editor](${docs("packages/react")})
- [UI components (React)](${docs("ui-react")})
- [API reference](${docs("reference/api")})
- [Using Editora with AI](${docs("ai-usage")})
- [Comparison with TinyMCE, CKEditor, Tiptap, Quill and Lexical](${docs("getting-started/alternatives")})

## Tools for AI assistants

- [components.json](${DOCS_URL}/components.json): every component with its package, name, docs page and Storybook story
- [Docs in one file](${DOCS_URL}/llms.txt)
- MCP server: \`npx @editora/cli mcp\` (search, read and copy components)

## Optional

- [Full details for this site](${SITE_URL}/llms-full.txt)
- [Storybook](${STORYBOOK_URL})
- [Source on GitHub](${GITHUB_URL})
`;
writeFileSync(join(client, "llms.txt"), llms);

const llmsFull = `${llms}
---

## Install

${install}

## Plugin presets

${presets}

## Questions and answers

${faqMd}

## All ${componentsData.count} UI components

${componentsMd}
`;
writeFileSync(join(client, "llms-full.txt"), llmsFull);

console.log(
  `ai files: llms.txt, llms-full.txt, ${Object.keys(pages).length} Markdown pages`,
);
