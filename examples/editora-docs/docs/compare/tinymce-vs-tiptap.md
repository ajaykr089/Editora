---
title: "TinyMCE vs Tiptap (2026): license, price, features"
sidebar_label: TinyMCE vs Tiptap
sidebar_position: 1
description: "TinyMCE vs Tiptap in December 2026: GPL vs MIT, license keys, what each paid plan costs, ready-made UI vs headless, setup code side by side, and which one to pick for your app."
keywords: [tinymce vs tiptap, tiptap vs tinymce, tinymce or tiptap, tinymce alternative, tiptap alternative, tinymce license, tiptap pricing, react rich text editor]
---

# TinyMCE vs Tiptap

TinyMCE and Tiptap are both popular JavaScript rich text editors, but they solve different problems. **TinyMCE is a finished editor**: you get a toolbar, menus and dialogs on day one. **Tiptap is a headless framework** on top of ProseMirror: you get an editing engine and build the interface yourself. The licenses and the way you pay also differ a lot.

:::note Checked on 15 December 2026
Versions are from npm (TinyMCE 8.11.1, Tiptap 3.35.2). Prices are from each vendor's own pricing page on that day. Vendors change both; follow the links in [Sources](#sources) before you decide.
:::

## The short answer

- **Pick TinyMCE** if you want a complete, familiar WYSIWYG editor with little UI work, and either your app can use the GPL or you are happy to pay per editor load.
- **Pick Tiptap** if you want full control of the look and the document model (custom nodes, a Notion-style editor) and you have front-end time to build the toolbar, menus and dialogs.
- **Consider a third option** if you want TinyMCE's ready-made UI with Tiptap's permissive MIT license. See [where Editora fits](#where-editora-fits) at the end.

## Side by side

| | TinyMCE | Tiptap |
| --- | --- | --- |
| Latest version (npm) | 8.11.1 | 3.35.2 |
| License of the editor | GPL-2.0-or-later, or a commercial license | MIT |
| Key needed to self-host | Yes. TinyMCE 8 is **disabled** without a `license_key` (`'gpl'` or a commercial key) | No |
| User interface | Toolbar, menus, dialogs, skins included | None. You build it (headless) |
| Built on | Its own engine, edits the DOM | ProseMirror, a schema-based document model |
| Stored content | HTML | HTML or ProseMirror JSON |
| Tables, lists, links, images | Included (open-source plugins) | Open-source extensions, your UI |
| Comments, revision history | Paid plans and add-ons | Paid plans (Tiptap Platform) |
| Real-time collaboration | Not in the open-source editor | Open-source Yjs extension; hosted sync is paid |
| Word (DOCX) import and export | Paid add-ons | Paid plans |
| Framework wrappers | React, Vue, Angular, Svelte, Blazor, web component and more | React, Vue, Svelte and vanilla JS |
| npm downloads, week to 14 Dec 2026 | about 1.6 million | about 43 million (`@tiptap/core`, also pulled in by other tools) |

## Licensing: the biggest difference

**TinyMCE** is licensed under the GPL version 2 or later. TinyMCE 7 began asking for a license key, and in TinyMCE 8 a self-hosted editor without one is disabled. For open-source use you set:

```js
tinymce.init({
  selector: "#editor",
  license_key: "gpl",
});
```

The GPL is a copyleft license. If you distribute software that includes TinyMCE under the GPL, your own code may have to be released under a compatible license. Many companies avoid that question by buying a commercial license, which is priced by **editor loads**.

**Tiptap's editor is MIT**, with no key and no usage limit. You can ship it in a closed-source product. What Tiptap sells are the cloud and Pro features around the editor: hosted collaboration, comments, document history, AI and DOCX conversion.

## What you pay

| | TinyMCE (tiny.cloud) | Tiptap (tiptap.dev) |
| --- | --- | --- |
| Free | Self-hosted GPL; or the Cloud Free plan with 1,000 editor loads a month | Open-source editor and extensions (MIT). No free cloud plan |
| Entry paid plan | Essential, $79 a month billed yearly, 5,000 loads | Start, $49 a month billed yearly ($59 monthly) |
| Next plan | Professional, $145 a month billed yearly, 20,000 loads | Team, $149 a month billed yearly |
| Over the limit | $40 per extra 1,000 loads | Plan limits on cloud documents and developer seats |
| Comments | Professional and Enterprise | Included from Start |
| Revision history, suggested edits | Add-ons on Professional ($79 a month each) | Document history from Start; tracked changes is a priced add-on |
| AI | Add-on from $133 a month | In-line AI from Start; AI Toolkit priced separately |

The models are different. TinyMCE charges for **how often the editor loads**, so cost grows with traffic. Tiptap charges a **flat plan** for its cloud features, so cost grows with how many of them you use. If you only need a basic editor, both are free: TinyMCE under the GPL, Tiptap under MIT.

## Setup code

**TinyMCE in React** (self-hosted, GPL):

```jsx
import { Editor } from "@tinymce/tinymce-react";

export function PostEditor() {
  return (
    <Editor
      tinymceScriptSrc="/tinymce/tinymce.min.js"
      init={{
        license_key: "gpl",
        plugins: "lists link table",
        toolbar: "bold italic | bullist numlist | link table",
      }}
    />
  );
}
```

You get a working toolbar immediately.

**Tiptap in React**:

```jsx
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";

export function PostEditor() {
  const editor = useEditor({ extensions: [StarterKit], content: "<p>Hello</p>" });
  if (!editor) return null;

  return (
    <>
      <button onClick={() => editor.chain().focus().toggleBold().run()}>Bold</button>
      <EditorContent editor={editor} />
    </>
  );
}
```

Every button, menu, link dialog and table control is code you write and style. That is Tiptap's strength, because nothing limits you, and also its cost.

## Which one to pick

**Choose TinyMCE when**

- Non-technical users expect a Word-like toolbar and you don't want to design one.
- You need many formatting features quickly, such as tables, image editing and a code view.
- Your project is GPL-compatible, or the cost per editor load fits your budget.

**Choose Tiptap when**

- The editor is a core part of your product and has to look like your product.
- You need custom content types (mentions, embeds, callouts, blocks) with a strict schema.
- You want JSON content you can validate and transform on the server.
- You can spend days to weeks building and testing the editor UI.

**Migrating between them**: both store HTML, so content usually moves across. Going from TinyMCE to Tiptap, anything Tiptap's schema does not know (custom classes, inline styles, unusual tags) is dropped unless you add extensions for it. Test with real documents.

## Where Editora fits

[Editora](../intro.md) sits between the two. Like TinyMCE, it is a **finished editor with a toolbar**. Like Tiptap, it is **MIT with no license key and no load limits**. [Comments](../plugins/comments.md), track changes, version diff and approvals are [plugins in the free packages](../editor/plugins/index.md), and so is [Yjs collaboration](../guide/features.md#collaboration-and-quality) with a sync server you run yourself. [Word import and export](../content-tools/docx.md) and [accessible PDF export](../content-tools/pdf.md) are MIT packages too.

```tsx
import { EditoraEditor } from "@editora/react";
import { BoldPlugin, ItalicPlugin, TablePlugin } from "@editora/plugins";
import "@editora/plugins/styles.css";
import "@editora/themes/themes/default.css";

export function PostEditor() {
  return <EditoraEditor plugins={[BoldPlugin(), ItalicPlugin(), TablePlugin()]} />;
}
```

To be fair about the trade-off: Editora is **much newer and much smaller** than either (about a thousand npm downloads a week). It has no hosted collaboration service, and paid help comes from one maintainer, [quoted per job](../support.md#paid-help-for-your-team), rather than a support contract. If those matter more than the license, TinyMCE or Tiptap is the safer choice. If you are leaving Tiptap, [@editora/rich-text-convert](../content-tools/rich-text-convert.md) converts ProseMirror JSON to HTML and reports anything it could not keep. Migrations from either editor can also be done for you as paid work.

## Related comparisons

- [TinyMCE vs CKEditor 5](./tinymce-vs-ckeditor.md)
- [TinyMCE vs Lexical](./tinymce-vs-lexical.md)
- [Lexical vs Tiptap](./lexical-vs-tiptap.md)
- [TinyMCE alternatives](./tinymce-alternatives.md) and [Tiptap alternatives](./tiptap-alternatives.md)
- [Editora vs TinyMCE, CKEditor, Tiptap, Quill and Lexical](../getting-started/alternatives.md)

## Sources

- TinyMCE license key and GPL: [tiny.cloud/docs/tinymce/latest/license-key](https://www.tiny.cloud/docs/tinymce/latest/license-key/)
- TinyMCE pricing: [tiny.cloud/pricing](https://www.tiny.cloud/pricing/)
- Tiptap pricing and MIT license: [tiptap.dev/pricing](https://tiptap.dev/pricing)
- Versions and downloads: npm ([tinymce](https://www.npmjs.com/package/tinymce), [@tiptap/core](https://www.npmjs.com/package/@tiptap/core))

Something out of date? [Open an issue](https://github.com/ajaykr089/Editora/issues) and we will correct it.
