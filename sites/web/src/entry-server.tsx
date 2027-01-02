import { renderToString } from "react-dom/server";
import { App } from "./App";
import {
  matchRoute,
  normalizePath,
  routes,
  notFound,
  type RouteDef,
} from "./routes";
import type { SiteMeta } from "./shell/Layout";
import "./styles/site.css";

export { routes, notFound };
export type { RouteDef };

export async function render(pathname: string, meta: SiteMeta) {
  const route = matchRoute(pathname);
  const { default: Page } = await route.load();
  const html = renderToString(
    <App path={normalizePath(pathname)} meta={meta} Page={Page} />,
  );
  return { html, route };
}

/** Plugin counts for the editor playground's presets, read from the preset modules themselves. */
export async function playgroundCounts() {
  const [essentials, lite, full] = await Promise.all([
    import("./editor-page/presets/Essentials"),
    import("./editor-page/presets/Lite"),
    import("./editor-page/presets/Full"),
  ]);
  return {
    essentials: essentials.names.length,
    lite: lite.names.length,
    full: full.names.length,
  };
}

// Data the pre-render publishes as structured data and llms.txt, so it matches the pages exactly.
export { faqs } from "./data/faq";
export { markdownFaqs } from "./markdown-page/faq";
export { reactNativeFaqs } from "./react-native-page/faq";
export * as exampleApp from "./react-native-page/example-app";
export { guides } from "./guides";
export { fillGuide } from "./guides/markdown";
export { default as componentsData } from "./data/components.generated.json";
export { SITE_URL, DOCS_URL, STORYBOOK_URL, GITHUB_URL } from "./data/site";
export { showcaseTabs } from "./home/showcase-data";
