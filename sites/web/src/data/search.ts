import components from "./components.generated.json";
import { guides, guidePath } from "../guides";
import { docs, GITHUB_URL, mainNav, STORYBOOK_URL } from "./site";

export type SearchEntry = {
  label: string;
  href: string;
  group: "Pages" | "Components" | "Docs" | "Packages" | "Elsewhere";
  hint?: string;
  keywords?: string;
};

// The site's pages, every ui-react component, the main docs sections and the packages.

export const searchIndex: SearchEntry[] = [
  {
    label: "Home",
    href: "/",
    group: "Pages",
    hint: "The Editora home page",
  },
  ...mainNav
    .filter((item) => !item.external)
    .map((item) => ({
      label: item.label,
      href: item.href,
      group: "Pages" as const,
      hint: item.hint,
      keywords: item.keywords,
    })),
  {
    label: "React Native example app",
    href: "/react-native/example-app/",
    group: "Pages",
    hint: "Sitebook: an open-source Expo app with 15 packages, to try and copy from",
    keywords: "expo android apk download demo sample starter field service sitebook",
  },

  ...guides.map((g) => ({
    label: g.title,
    href: guidePath(g.slug),
    group: "Pages" as const,
    hint: "Guide",
    keywords: g.shortTitle,
  })),
  {
    label: "About and contact",
    href: "/about/",
    group: "Pages",
    hint: "Who makes Editora, and how to reach us",
  },
  {
    label: "Installation",
    href: docs("getting-started/installation"),
    group: "Docs",
    keywords: "install npm setup",
  },
  {
    label: "Quick start",
    href: docs("getting-started/quick-start"),
    group: "Docs",
    keywords: "getting started first editor",
  },
  {
    label: "Plugins",
    href: docs("packages/plugins"),
    group: "Docs",
    keywords: "toolbar bold table media",
  },
  {
    label: "Theming",
    href: docs("guide/theming"),
    group: "Docs",
    keywords: "theme dark css variables tokens",
  },
  {
    label: "Keyboard shortcuts",
    href: docs("guide/keyboard-shortcuts"),
    group: "Docs",
    keywords: "keys hotkeys keymap",
  },
  {
    label: "Web component",
    href: docs("guide/web-component"),
    group: "Docs",
    keywords: "html cdn vanilla editora-editor",
  },
  {
    label: "Custom plugins",
    href: docs("guide/custom-plugins"),
    group: "Docs",
    keywords: "extend write plugin",
  },
  {
    label: "API reference",
    href: docs("reference/api"),
    group: "Docs",
    keywords: "methods options events",
  },
  {
    label: "CLI",
    href: docs("reference/cli"),
    group: "Docs",
    keywords: "editora add init command line",
  },
  {
    label: "UI React",
    href: docs("ui-react"),
    group: "Docs",
    keywords: "components react ui kit",
  },
  {
    label: "Blocks",
    href: docs("ui-react/blocks"),
    group: "Docs",
    keywords: "sections templates copy",
  },
  {
    label: "Headless hooks",
    href: docs("ui-react/headless"),
    group: "Docs",
    keywords: "unstyled primitives hooks",
  },
  {
    label: "Using Editora with AI",
    href: docs("ai-usage"),
    group: "Docs",
    keywords: "llm mcp components.json prompt",
  },
  {
    label: "What's new",
    href: docs("whats-new"),
    group: "Docs",
    keywords: "changelog release notes",
  },
  {
    label: "Editor alternatives",
    href: docs("getting-started/alternatives"),
    group: "Docs",
    keywords: "tinymce ckeditor tiptap quill lexical compare",
  },
  {
    label: "UI kit alternatives",
    href: docs("getting-started/ui-alternatives"),
    group: "Docs",
    keywords: "shadcn mui mantine chakra compare",
  },

  {
    label: "@editora/react-native",
    href: docs("react-native/editor"),
    group: "Packages",
    hint: "Rich text editor for iOS and Android",
    keywords: "expo mobile wysiwyg toolbar",
  },
  ...(
    [
      ["viewer", "Shows saved rich text as native text", "html render webview"],
      ["markdown", "Markdown and AI answers as native text", "streaming llm chat"],
      ["composer", "The message box of a chat", "chat input mentions voice attachments"],
      ["drafts", "Drafts and offline sending", "autosave outbox queue retry"],
      ["ai-review", "Accept or reject AI changes on the phone", "llm ollama openai"],
      ["documents", "PDF, Word and Markdown files on the phone", "docx export import share"],
      ["ui", "24 components for React Native", "button sheet date picker toast"],
      ["sortable", "Drag-and-drop lists, grids and boards", "dnd reorder kanban tags draggable"],
      ["charts", "Charts, gauges and heat maps on the phone", "graph line bar candlestick donut sparkline"],
      ["data-grid", "Tables with sort, filters, groups and editing", "data table spreadsheet excel csv rows columns"],
      ["workflow", "Build and follow workflows on the phone", "flow chart node editor automation canvas"],
      ["signature", "Signatures and drawing, as PNG or SVG", "sign pad e-signature draw annotate photo"],
      ["document-preview", "PDF, Word and CSV files shown in the app", "pdf viewer docx file preview document"],
      ["icons", "504 icons for React Native", "svg"],
    ] as const
  ).map(([name, hint, keywords]) => ({
    label: `@editora/react-native-${name}`,
    href: docs(`react-native/${name}`),
    group: "Packages" as const,
    hint,
    keywords: `expo mobile ${keywords}`,
  })),
  {
    label: "@editora/core",
    href: docs("packages/core"),
    group: "Packages",
    hint: "Editor engine and web component",
    keywords: "core",
  },
  {
    label: "@editora/react",
    href: docs("packages/react"),
    group: "Packages",
    hint: "React editor component",
    keywords: "react",
  },
  {
    label: "@editora/plugins",
    href: docs("packages/plugins"),
    group: "Packages",
    hint: "60 editor plugins",
    keywords: "plugins",
  },
  {
    label: "@editora/ui-react",
    href: docs("ui-react"),
    group: "Packages",
    hint: "React UI kit",
    keywords: "ui react components",
  },
  {
    label: "@editora/ui-core",
    href: docs("ui-core"),
    group: "Packages",
    hint: "Web component UI kit",
    keywords: "ui core elements",
  },

  {
    label: "Storybook playground",
    href: STORYBOOK_URL,
    group: "Elsewhere",
    hint: "Every story and control",
    keywords: "stories demo",
  },
  {
    label: "GitHub repository",
    href: GITHUB_URL,
    group: "Elsewhere",
    keywords: "source code repo",
  },

  ...components.components.map((c) => ({
    label: c.name,
    href: `/components#c-${c.slug}`,
    group: "Components" as const,
    hint: c.group,
    keywords: `${c.slug} ${c.description}`,
  })),
];
