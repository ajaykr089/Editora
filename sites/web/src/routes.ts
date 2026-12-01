import type * as React from "react";

export type RouteDef = {
  path: string;
  /** Full document title. */
  title: string;
  description: string;
  /** The page module, as Vite's manifest names it, so the pre-render can preload its chunk. */
  source: string;
  load: () => Promise<{ default: React.ComponentType }>;
};

const suffix = " | Editora";

export const routes: RouteDef[] = [
  {
    path: "/",
    // Kept from the current site so the page's search ranking carries over.
    title: "Editora: Free Open-Source Rich Text Editor for React & JS",
    description:
      "Editora is a free, MIT-licensed rich text editor and UI kit for React and the web: 40+ plugins, 150+ components, typed and tree-shakable.",
    source: "src/pages/Home.tsx",
    load: () => import("./pages/Home"),
  },
  {
    path: "/components",
    title: `Components${suffix}`,
    description:
      "Every Editora UI component for React and web components, with live previews, docs and Storybook links.",
    source: "src/pages/Components.tsx",
    load: () => import("./pages/Components"),
  },
  {
    path: "/blocks",
    title: `Blocks and templates${suffix}`,
    description:
      "Ready-made page sections and admin templates built with Editora UI, ready to copy into your app.",
    source: "src/pages/Blocks.tsx",
    load: () => import("./pages/Blocks"),
  },
  {
    path: "/editor",
    title: `Editor playground${suffix}`,
    description:
      "Try the Editora rich text editor with the lite, full and enterprise plugin presets, and see what each one costs.",
    source: "src/pages/Editor.tsx",
    load: () => import("./pages/Editor"),
  },
  {
    path: "/themes",
    title: `Themes${suffix}`,
    description:
      "Build an Editora theme: pick colours, radius and type scale, preview the components live, and copy the CSS.",
    source: "src/pages/Themes.tsx",
    load: () => import("./pages/Themes"),
  },
];

export const notFound: RouteDef = {
  path: "/404",
  title: `Page not found${suffix}`,
  description: "This page does not exist on editora-free.netlify.app.",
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
