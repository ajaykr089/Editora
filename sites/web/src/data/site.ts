// Every outbound URL the shell uses lives here, so the link check has one list to verify.
declare const __SITE_URL__: string;
declare const __DOCS_URL__: string;
declare const __STORYBOOK_URL__: string;

/** The public address of this site, from SITE_URL at build time (see vite.config.ts). */
export const SITE_URL = __SITE_URL__;
/** The docs and Storybook, from DOCS_URL and STORYBOOK_URL at build time. */
export const DOCS_URL = __DOCS_URL__;
export const STORYBOOK_URL = __STORYBOOK_URL__;
export const GITHUB_URL = "https://github.com/ajaykr089/Editora";
export const NPM_URL = "https://www.npmjs.com/org/editora";
/** Paid help, sponsorship and business questions. Free questions and bugs go to GitHub issues. */
export const SUPPORT_EMAIL = "support@editorakit.dev";
/** A mailto link with the subject filled in, so enquiries arrive sorted. */
export const supportMail = (subject: string) =>
  `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Editora: ${subject}`)}`;

export const docs = (path: string) => `${DOCS_URL}/docs/${path}`;

export type NavItem = {
  label: string;
  href: string;
  /** Opens another Editora site (docs or Storybook). */
  external?: boolean;
  /** Shown in search results under the label. */
  hint?: string;
  /** More words the search finds this page by. */
  keywords?: string;
};

export const mainNav: NavItem[] = [
  {
    label: "Components",
    href: "/components/",
    hint: "Every ui-react component, live",
  },
  {
    label: "Blocks",
    href: "/blocks/",
    hint: "Ready-made sections and admin templates",
  },
  {
    label: "Editor",
    href: "/editor/",
    hint: "Try the editor and its plugin presets",
  },
  {
    label: "Markdown",
    href: "/markdown/",
    hint: "WYSIWYG Markdown editor with live preview and .md export",
  },
  {
    label: "React Native",
    href: "/react-native/",
    hint: "Rich text editor and viewer, chat, charts, PDF and Word, a UI kit and icons for iOS and Android",
    keywords: "expo ios android mobile app viewer html webview",
  },
  { label: "Themes", href: "/themes/", hint: "Build a theme and copy the CSS" },
  {
    label: "Guides",
    href: "/guides/",
    hint: "Pasting, storage, browsers, accessibility, size and colour",
    keywords: "articles blog learn word paste contenteditable wcag contrast bundle",
  },
  {
    label: "Docs",
    href: docs("intro"),
    external: true,
    hint: "Guides and API reference",
  },
  {
    label: "Playground",
    href: STORYBOOK_URL,
    external: true,
    hint: "Every story in Storybook",
  },
];

export type FooterColumn = { title: string; links: NavItem[] };

// Eight links in every column, so the columns end on the same line.
export const footerColumns: FooterColumn[] = [
  {
    title: "Product",
    links: [
      { label: "Components", href: "/components/" },
      { label: "Blocks", href: "/blocks/" },
      { label: "Editor", href: "/editor/" },
      { label: "Markdown editor", href: "/markdown/" },
      { label: "React Native", href: "/react-native/" },
      { label: "Themes", href: "/themes/" },
      { label: "Guides", href: "/guides/" },
      { label: "Playground", href: STORYBOOK_URL, external: true },
    ],
  },
  {
    title: "Docs",
    links: [
      {
        label: "Installation",
        href: docs("getting-started/installation"),
        external: true,
      },
      {
        label: "Quick start",
        href: docs("getting-started/quick-start"),
        external: true,
      },
      { label: "API reference", href: docs("reference/api"), external: true },
      { label: "CLI", href: docs("reference/cli"), external: true },
      {
        label: "Using Editora with AI",
        href: docs("ai-usage"),
        external: true,
      },
      {
        label: "React Native docs",
        href: docs("react-native/overview"),
        external: true,
      },
      {
        label: "Security and autosave",
        href: docs("guide/security-autosave"),
        external: true,
      },
      { label: "What's new", href: docs("whats-new"), external: true },
    ],
  },
  {
    title: "Compare",
    links: [
      {
        label: "Editor alternatives",
        href: docs("getting-started/alternatives"),
        external: true,
      },
      {
        label: "TinyMCE vs Tiptap",
        href: docs("compare/tinymce-vs-tiptap"),
        external: true,
      },
      {
        label: "TinyMCE vs CKEditor",
        href: docs("compare/tinymce-vs-ckeditor"),
        external: true,
      },
      {
        label: "TinyMCE alternatives",
        href: docs("compare/tinymce-alternatives"),
        external: true,
      },
      {
        label: "TinyMCE premium, free",
        href: docs("compare/tinymce-premium-plugins-free-alternatives"),
        external: true,
      },
      {
        label: "Tiptap alternatives",
        href: docs("compare/tiptap-alternatives"),
        external: true,
      },
      {
        label: "CKEditor alternatives",
        href: docs("compare/ckeditor-alternatives"),
        external: true,
      },
      {
        label: "UI kit alternatives",
        href: docs("getting-started/ui-alternatives"),
        external: true,
      },
    ],
  },
  {
    title: "Community",
    links: [
      { label: "GitHub", href: GITHUB_URL, external: true },
      { label: "Releases", href: `${GITHUB_URL}/releases`, external: true },
      {
        label: "Why try Editora (dev.to)",
        href: "https://dev.to/ajaykr089/every-web-developer-should-try-editora-at-least-once-heres-why-2cag",
        external: true,
      },
      { label: "Issues", href: `${GITHUB_URL}/issues`, external: true },
      { label: "About and contact", href: "/about/" },
      { label: "Support", href: "/support/" },
      { label: "Privacy", href: "/privacy/" },
      { label: "npm", href: NPM_URL, external: true },
    ],
  },
];
