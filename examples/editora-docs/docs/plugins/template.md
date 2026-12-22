---
title: Template Plugin
description: Reusable template insertion with search, categories, and sanitization.
keywords: [editora, plugins, template]
---

# Template Plugin

Reusable template insertion with search, categories, and sanitization.

## Installation and Import

```ts
import {
  TemplatePlugin,
  addCustomTemplate,
  getAllTemplates,
  getTemplateCategories,
  getTemplatesByCategory,
  searchTemplates,
  sanitizeTemplate,
  validateTemplate,
} from "@editora/plugins";
// or subpath: "@editora/plugins/template"
```

## Usage

```ts
const plugins = [TemplatePlugin()];
```


## Try it

```tsx live
function TemplateDemo() {
  const plugins = React.useMemo(
    () => [BoldPlugin(), ItalicPlugin(), TemplatePlugin(), HistoryPlugin()],
    [],
  );

  return (
    <EditoraEditor
      plugins={plugins}
      defaultValue="<p>Open the template picker from the toolbar and insert one of the built-in templates.</p>"
    />
  );
}
```

## Add Custom Templates

```ts
import { TemplatePlugin, addCustomTemplate } from "@editora/plugins";

addCustomTemplate({
  id: "invoice-basic",
  name: "Invoice (Basic)",
  category: "Billing",
  description: "Simple invoice template",
  html: `
    <h1>Invoice</h1>
    <p><strong>Customer:</strong> {{customer.name}}</p>
    <p><strong>Date:</strong> {{today}}</p>
    <p><strong>Total:</strong> {{invoice.total}}</p>
  `,
  tags: ["invoice", "billing"],
});

const plugins = [TemplatePlugin()];
```

## Command Matrix

| Action | Command | Shortcut | Toolbar |
| --- | --- | --- | --- |
| Open template dialog | `insertTemplate` | None | `Template` |

## Config Options

This plugin does not expose plugin-level runtime config. Template data can be extended through helper APIs.

## Template Helper APIs

- `getAllTemplates()`
- `getTemplatesByCategory(category)`
- `getTemplateCategories()`
- `searchTemplates(query)`
- `addCustomTemplate(template)`
- `validateTemplate(template)`
- `sanitizeTemplate(html)`

## Behavior

- Search, categories and a preview of the selected template
- Inserts at the cursor, or replaces the document after asking; each is one undo step
- In a list the template goes after the list; in a table cell it goes into the cell
- Sanitizes templates before showing them and before inserting them

## Security Notes

- Sanitization is DOMPurify-based
- Scripts, event handlers, `javascript:` links, style sheets and form controls are removed; formatting, tables, images and links are kept
- Sanitization is always on, for the preview as well as for the document, and template names are only shown as text

## Validation Checklist

- Custom template add/search/category flows are stable
- Inserted template remains editable
- Undo/redo captures template insertion correctly
