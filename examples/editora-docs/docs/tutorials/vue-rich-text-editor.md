---
title: "Add a rich text editor to Vue 3"
description: "A free, MIT rich text editor in a Vue 3 + Vite app with the <editora-editor> web component: one Vite setting, v-bind for the starting content and an event for every change. Tested with Vue 3.5."
sidebar_label: "Vue"
sidebar_position: 6
keywords: [vue rich text editor, vue 3 wysiwyg editor, vue editor component, web component, editora]
---

# Add a rich text editor to Vue 3

Editora's editor is a web component, `<editora-editor>`, so Vue uses it as it is: no wrapper package. This guide adds it to a Vue 3 + Vite app and keeps its HTML in a `ref`.

Tested on 16 December 2026 with Vue 3.5, Vite 8 and `@editora/core` 1.5.3.

## 1. Install

```bash
npm install @editora/core
```

## 2. Tell Vue it's a custom element

Without this, Vue looks for a Vue component named `editora-editor` and warns that it can't find one:

```ts title="vite.config.ts"
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [
    vue({
      template: {
        compilerOptions: { isCustomElement: (tag) => tag === "editora-editor" },
      },
    }),
  ],
});
```

## 3. Use the editor

```vue title="src/components/PostEditor.vue"
<script setup lang="ts">
import { ref } from "vue";
import "@editora/core/webcomponent";
import "@editora/core/webcomponent.css";

const html = ref("<p>Hello from Vue.</p>");

function onChange(event: Event) {
  html.value = (event as CustomEvent<{ html: string }>).detail.html;
}
</script>

<template>
  <!-- The editor reads data-initial-content once; after that it owns its content and reports each change. -->
  <editora-editor
    toolbar-items="undo redo | heading | bold italic underline | bullist numlist | link table"
    placeholder="Write your post…"
    :data-initial-content="html"
    @content-change="onChange"
  ></editora-editor>
</template>
```

`html` now follows every change, so you can send it to your API when the user saves.

The editor loads only the plugins its toolbar uses (here: headings, formatting, lists, links and tables). To add more, name them in `toolbar-items`, for example `fontSize textColor insertImage`, or set `plugins="all"`. See [which plugins load](../editor/web-component/index.md#which-plugins-load).

## Open a different document

`data-initial-content` is read once, when the editor starts. To show another document in the same place, give the editor a `:key`, so Vue creates a new one:

```vue
<editora-editor :key="post.id" :data-initial-content="post.body" @content-change="onChange"></editora-editor>
```

## Dark mode

Set the `theme` attribute: `:theme="dark ? 'dark' : 'light'"`.

## Save safely

Clean the HTML on your server with a sanitizer before you store it or show it to other people. See [Security and autosave](../guide/security-autosave.md).

## Next steps

- Every attribute, method and event: [web component reference](../editor/web-component/index.md).
- A full Vue app with sign-in, a blog and this editor: run `npm create editora@latest` and pick Vue.
- [Plain HTML, Laravel, Django or Rails](./html-rich-text-editor.md), with a normal form post.
