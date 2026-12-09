import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    vue({
      template: {
        compilerOptions: {
          // Editora's components are custom elements: Vue renders them as they are instead of looking for
          // Vue components with these names.
          isCustomElement: (tag) => tag.startsWith("ui-") || tag === "editora-editor" || tag === "editora-workflow",
        },
      },
    }),
  ],
});
