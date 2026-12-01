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
