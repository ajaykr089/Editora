import adapter from "@sveltejs/adapter-static";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    sveltekit({
      // A single-page app: every address is served the same page (build/200.html), and the router in the
      // browser shows the right page. Most hosts need a rewrite to it; see the README.
      adapter: adapter({ fallback: "200.html" }),
    }),
  ],
});
