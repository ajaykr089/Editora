# @editora/template

[![Version](https://img.shields.io/npm/v/@editora/template)](https://www.npmjs.com/package/@editora/template)
[![License](https://img.shields.io/npm/l/@editora/template)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/template)](https://bundlephobia.com/package/@editora/template)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/


Template plugin for Editora rich text editor.

## What It Does

- Opens a template picker with search, categories and a preview.
- Inserts the template at the cursor, or replaces the document (it asks first when there is something in it).
- Each of the two is one undo step.
- Sanitizes template HTML before showing it and before inserting it. Formatting, tables, images, links and alignment are kept.

## Installation

```bash
npm install @editora/template
```

If you are installing plugins as a bundle:

```bash
npm install @editora/plugins
```

## Usage

```ts
import { TemplatePlugin } from "@editora/template";

const plugins = [TemplatePlugin()];
```

## Exports

- `TemplatePlugin()`
- `PREDEFINED_TEMPLATES`
- `addCustomTemplate(template)`
- `getAllTemplates()`
- `getTemplatesByCategory(category)`
- `getTemplateCategories()`
- `searchTemplates(query)`
- `sanitizeTemplate(html)`
- `validateTemplate(template)`
- `Template` type

## Add Custom Templates

```ts
import { addCustomTemplate, type Template } from "@editora/template";

const invoiceTemplate: Template = {
  id: "invoice-basic",
  name: "Invoice",
  category: "Business",
  description: "Basic invoice document",
  html: "<h2>Invoice</h2><p>Bill To: {{ customer_name }}</p>",
};

addCustomTemplate(invoiceTemplate);
```

## Toolbar Command

- Command: `insertTemplate`
- Toolbar label: `Template`

## Notes

- Scripts, event handlers, `javascript:` links, style sheets and form controls are removed from templates.
- In a list, the template goes after the list; in a table cell, it goes into the cell.
- `{{ placeholders }}` are inserted as text. Filling them in is up to your app or the merge tag plugin.
- Template insertion works in both React wrapper and web component editors.
