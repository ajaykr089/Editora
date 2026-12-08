---
"@editora/ui-core": patch
---

The Svelte and Vue template typings (`@editora/ui-core/svelte`, `@editora/ui-core/vue`), the Custom Elements Manifest and the VS Code HTML data now list every attribute a component honours. Before, they only had the attributes a component watches for changes, so `svelte-check` rejected templates that work: `<ui-layout sidebar-label="App">`, and `name`, `value` or `required` on `<ui-checkbox>`. Added: attributes components read when they render (`sidebar-label`, `allow-duplicates`, `no-loop`, `virtualized`, `jump-label` and others), and `name`, `required` and `form` on every form-associated element.
