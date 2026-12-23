# @editora/merge-tag

[![Version](https://img.shields.io/npm/v/@editora/merge-tag)](https://www.npmjs.com/package/@editora/merge-tag)
[![License](https://img.shields.io/npm/l/@editora/merge-tag)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/merge-tag)](https://bundlephobia.com/package/@editora/merge-tag)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/


Merge tag plugin for Editora rich text editor.

## What It Does

- Inserts merge tags/placeholders from a searchable dialog.
- Supports custom categories and tags.
- Supports custom token formatting.
- Supports keyboard navigation in the picker.
- Inserts non-editable inline merge-tag tokens.

## Installation

```bash
npm install @editora/merge-tag
```

Or bundle install:

```bash
npm install @editora/plugins
```

## Usage

```ts
import { MergeTagPlugin } from "@editora/merge-tag";

const plugins = [MergeTagPlugin({ tags: [{ key: "first_name", label: "First Name" }] })];
```

There are no tags until you give some; the dialog says so. The tag is written into the document (`{{ first_name }}`); replacing it is up to the program that sends your mail or letters.

## Plugin Options

```ts
interface MergeTagItem {
  key?: string;
  label: string;
  category?: string;
  preview?: string;
  description?: string;
  value?: string;
}

interface MergeTagCategory {
  id?: string;
  name: string;
  tags: MergeTagItem[];
}

interface MergeTagDialogOptions {
  title?: string;
  searchPlaceholder?: string;
  emptyStateText?: string;
  cancelText?: string;
  insertText?: string;
  showPreview?: boolean;
  notSetUpText?: string;
  previewLabel?: string;
}

interface MergeTagPluginOptions {
  tags?: MergeTagItem[];
  categories?: MergeTagCategory[];
  defaultCategory?: string;
  dialog?: MergeTagDialogOptions;
  tokenTemplate?: string | ((tag) => string);
}
```

## Functional Customization Example

```ts
import { MergeTagPlugin } from "@editora/merge-tag";

const mergeTag = MergeTagPlugin({
  categories: [
    {
      id: "CUSTOMER",
      name: "Customer",
      tags: [
        { key: "first_name", label: "First Name", value: "{{customer.first_name}}", preview: "John" },
        { key: "email", label: "Email", value: "{{customer.email}}", preview: "john@acme.com" }
      ]
    },
    {
      id: "ORDER",
      name: "Order",
      tags: [
        { key: "id", label: "Order ID", value: "{{order.id}}", preview: "#A-1024" }
      ]
    }
  ],
  defaultCategory: "CUSTOMER",
  dialog: {
    title: "Insert Variable",
    searchPlaceholder: "Search variables...",
    emptyStateText: "No variables found",
    cancelText: "Close",
    insertText: "Insert",
    showPreview: true
  },
  tokenTemplate: "{value}"
});
```

`tokenTemplate` placeholders supported in string mode:
- `{key}`
- `{label}`
- `{category}`
- `{value}`

## Toolbar Command

- Command: `insertMergeTag`
- Toolbar label: `Merge Tag`

## Exported Types

- `MergeTagItem`
- `MergeTagCategory`
- `MergeTagDialogOptions`
- `MergeTagPluginOptions`
