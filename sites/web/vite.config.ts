import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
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
