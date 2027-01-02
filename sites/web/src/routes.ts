import type * as React from "react";
import { guides } from "./guides";

export type RouteDef = {
  path: string;
  /** Full document title. */
  title: string;
  description: string;
  /** The page module, as Vite's manifest names it, so the pre-render can preload its chunk. */
  source: string;
  load: () => Promise<{ default: React.ComponentType }>;
  /** A guide: published as an Article, with its own dates in the sitemap. */
  guide?: string;
};

const suffix = " | Editora";

const guidePages: Record<string, RouteDef["load"]> = {
  "paste-from-word": () => import("./pages/guides/PasteFromWord"),
  "store-rich-text": () => import("./pages/guides/StoreRichText"),
  "browser-differences": () => import("./pages/guides/BrowserDifferences"),
  "accessible-content": () => import("./pages/guides/AccessibleContent"),
  "editor-bundle-size": () => import("./pages/guides/EditorBundleSize"),
  "accessible-theme-colours": () => import("./pages/guides/AccessibleThemeColours"),
};
const pageName = (slug: string) =>
  slug.replace(/(^|-)(\w)/g, (_, _dash, letter: string) => letter.toUpperCase());

// Titles and descriptions name what people search for (React UI components, rich text editor, WYSIWYG,
// admin template, theme builder) in plain words. Titles stay under 60 characters and descriptions near
// 155, so search results show them whole.
export const routes: RouteDef[] = [
  {
    path: "/",
    // Kept from the old home page so the page's search ranking carries over.
    title: "Editora: Free Open-Source Rich Text Editor for React & JS",
    description:
      "Free, MIT-licensed rich text (WYSIWYG) editor and React UI kit: 60 editor plugins, 156 components, web components, typed and server-render safe.",
    source: "src/pages/Home.tsx",
    load: () => import("./pages/Home"),
  },
  {
    path: "/components",
    title: `React UI Components: 156 Free and Accessible${suffix}`,
    description:
      "156 free, MIT-licensed React UI components with web component versions: forms, data tables, charts, date pickers, dialogs. Live previews and docs.",
    source: "src/pages/Components.tsx",
    load: () => import("./pages/Components"),
  },
  {
    path: "/blocks",
    title: `React Blocks and Admin Dashboard Templates${suffix}`,
    description:
      "Copy-paste React page sections (dashboard, sign in, pricing, checkout, settings, team) and two free admin dashboard templates built with Editora UI.",
    source: "src/pages/Blocks.tsx",
    load: () => import("./pages/Blocks"),
  },
  {
    path: "/editor",
    title: `Rich Text Editor Playground for React${suffix}`,
    description:
      "Try a free React rich text (WYSIWYG) editor in the browser: switch between 11, 31 and 59 plugins, see each preset's bundle size and copy the code.",
    source: "src/pages/Editor.tsx",
    load: () => import("./pages/Editor"),
  },
  {
    path: "/markdown",
    title: `WYSIWYG Markdown Editor Online, Free${suffix}`,
    description:
      "Free, open-source WYSIWYG Markdown editor with live preview. Write online, open a .md file, add tables and LaTeX math, then export to .md, HTML or PDF.",
    source: "src/pages/Markdown.tsx",
    load: () => import("./pages/Markdown"),
  },
  {
    path: "/react-native",
    title: `React Native Rich Text Editor and UI Kit${suffix}`,
    description:
      "Free rich text editor for React Native and Expo, with a viewer, AI chat, PDF and Word files, drag and drop, charts, data grids, signatures and a UI kit.",
    source: "src/pages/ReactNative.tsx",
    load: () => import("./pages/ReactNative"),
  },
  {
    path: "/react-native/example-app",
    title: `React Native Example App With Expo${suffix}`,
    description:
      "An open-source React Native and Expo app to try and copy from: reports with photos, AI corrections, signatures, PDF, chat, a plan, tables and charts.",
    source: "src/pages/ReactNativeExample.tsx",
    load: () => import("./pages/ReactNativeExample"),
  },
  {
    path: "/themes",
    title: `Theme Builder for React UI and Editor${suffix}`,
    description:
      "Build light and dark themes for Editora's React components and editor: colours, radius, density and fonts, with WCAG contrast checks. Copy CSS or React.",
    source: "src/pages/Themes.tsx",
    load: () => import("./pages/Themes"),
  },
  {
    path: "/guides",
    title: `Guides to Rich Text on the Web${suffix}`,
    description:
      "Tested guides to rich text on the web: pasting from Word, storing HTML, JSON or Markdown, browser differences, accessible content, size and colour.",
    source: "src/pages/Guides.tsx",
    load: () => import("./pages/Guides"),
  },
  ...guides.map((g) => ({
    path: `/guides/${g.slug}`,
    title: `${g.shortTitle}${suffix}`,
    description: g.description,
    source: `src/pages/guides/${pageName(g.slug)}.tsx`,
    load: guidePages[g.slug],
    guide: g.slug,
  })),
  {
    path: "/about",
    title: `About Editora: Who Makes It and How${suffix}`,
    description:
      "Who builds Editora, what you can use here for free, how the project is paid for, how we check what we publish, and how to contact us.",
    source: "src/pages/About.tsx",
    load: () => import("./pages/About"),
  },
  {
    path: "/support",
    title: `Support: Help With Editora for Your Team${suffix}`,
    description:
      "Free help for Editora on GitHub, private security reports, and paid help from the maintainer: integration, migration from TinyMCE or CKEditor, custom plugins.",
    source: "src/pages/Support.tsx",
    load: () => import("./pages/Support"),
  },
  {
    path: "/privacy",
    title: `Privacy Policy${suffix}`,
    description:
      "What editorakit.dev and the Editora docs collect when you visit: analytics only if you accept, Google ads, which cookies are set and how to change your choice.",
    source: "src/pages/Privacy.tsx",
    load: () => import("./pages/Privacy"),
  },
];

export const notFound: RouteDef = {
  path: "/404",
  title: `Page not found${suffix}`,
  description: "This page does not exist.",
  source: "src/pages/NotFound.tsx",
  load: () => import("./pages/NotFound"),
};

export function normalizePath(pathname: string) {
  const p = pathname.replace(/\/index\.html$/, "").replace(/\/+$/, "");
  return p === "" ? "/" : p;
}

export function matchRoute(pathname: string): RouteDef {
  const path = normalizePath(pathname);
  return routes.find((r) => r.path === path) ?? notFound;
}
