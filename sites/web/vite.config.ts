import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The public address of the site. Set SITE_URL when building for another domain (no trailing slash);
// canonical URLs, the sitemap, robots.txt, structured data and llms.txt all follow it.
const SITE_URL = (process.env.SITE_URL || "https://editora-free.netlify.app").replace(/\/+$/, "");
// Where the docs and Storybook live, if they move too (for example to docs.<your domain>).
const DOCS_URL = (process.env.DOCS_URL || "https://editora-ecosystem.netlify.app").replace(/\/+$/, "");
const STORYBOOK_URL = (process.env.STORYBOOK_URL || "https://editora-ecosystem-storybook.netlify.app").replace(/\/+$/, "");

export default defineConfig({
  define: {
    __SITE_URL__: JSON.stringify(SITE_URL),
    __DOCS_URL__: JSON.stringify(DOCS_URL),
    __STORYBOOK_URL__: JSON.stringify(STORYBOOK_URL),
  },
  plugins: [react()],
  build: {
    // The pre-render step reads the client manifest to find each page's chunk.
    manifest: true,
    cssCodeSplit: true,
  },
  ssr: {
    // Bundle Editora into the server build so its CSS imports resolve the same way as in the browser.
    noExternal: [/^@editora\//, /^@fontsource/],
  },
});
