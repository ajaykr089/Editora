// First, before anything can define <ui-tabs>.
import "./shell/tabs-scroll-shim";
import { createRoot, hydrateRoot } from "react-dom/client";
import { App } from "./App";
import { matchRoute, normalizePath } from "./routes";
import type { SiteMeta } from "./shell/Layout";
import "./styles/site.css";

function readMeta(): SiteMeta {
  const el = document.getElementById("site-meta");
  try {
    if (el?.textContent) return JSON.parse(el.textContent) as SiteMeta;
  } catch {
    // fall through to the dev defaults
  }
  return { version: "", stars: null, editorKb: null };
}

async function start() {
  const root = document.getElementById("root")!;
  const route = matchRoute(location.pathname);
  const { default: Page } = await route.load();
  const app = (
    <App
      path={normalizePath(location.pathname)}
      meta={readMeta()}
      Page={Page}
    />
  );
  if (root.firstElementChild) {
    hydrateRoot(root, app);
  } else {
    // Dev server: nothing was pre-rendered.
    document.title = route.title;
    createRoot(root).render(app);
  }
}

start();
