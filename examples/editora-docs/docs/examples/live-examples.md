---
title: Live rich text editor and UI examples
sidebar_label: Live Examples
description: "Try Editora in your browser: a live rich text editor, several editors on one page, themes, a code editor, toasts, icons, a data table and a full app."
keywords: [live examples, storybook, editor, ui, icons, toast]
---

# Live Examples

Runnable live examples for Editora editor and ecosystem packages using the hosted Storybook.

## Live URLs

- **Website:** [current docs site](/)
- **Storybook:** https://storybook.editorakit.dev/

## Storybook Host

Primary URL: `https://storybook.editorakit.dev`

## 1. Editor (Web Component) - Basic

<iframe
  title="Editor (Web Component) - Basic, live example"
  loading="lazy"
  src="https://storybook.editorakit.dev/?path=/story/editor-rich-text-editor-web-component--basic&full=1"
  width="100%"
  height="620"
  style={{ border: '1px solid var(--ifm-toc-border-color)', borderRadius: '12px', background: '#fff' }}
></iframe>

Direct link: `https://storybook.editorakit.dev/?path=/story/editor-rich-text-editor-web-component--basic`

## 2. Editor - Multiple Instances

<iframe
  title="Editor - Multiple Instances, live example"
  loading="lazy"
  src="https://storybook.editorakit.dev/?path=/story/editor-rich-text-editor-web-component-patterns-state--multiple-editors&full=1"
  width="100%"
  height="760"
  style={{ border: '1px solid var(--ifm-toc-border-color)', borderRadius: '12px', background: '#fff' }}
></iframe>

Direct link: `https://storybook.editorakit.dev/?path=/story/editor-rich-text-editor-web-component-patterns-state--multiple-editors`

## 3. Editor - Theme Switcher

<iframe
  title="Editor - Theme Switcher, live example"
  loading="lazy"
  src="https://storybook.editorakit.dev/?path=/story/editor-rich-text-editor-web-component-patterns-state--theme-switcher-editor-only&full=1"
  width="100%"
  height="760"
  style={{ border: '1px solid var(--ifm-toc-border-color)', borderRadius: '12px', background: '#fff' }}
></iframe>

Direct link: `https://storybook.editorakit.dev/?path=/story/editor-rich-text-editor-web-component-patterns-state--theme-switcher-editor-only`

## 4. Light Code Editor

<iframe
  title="Light Code Editor, live example"
  loading="lazy"
  src="https://storybook.editorakit.dev/?path=/story/ui-components-light-code-editor--feature-showcase&full=1"
  width="100%"
  height="760"
  style={{ border: '1px solid var(--ifm-toc-border-color)', borderRadius: '12px', background: '#fff' }}
></iframe>

Direct link: `https://storybook.editorakit.dev/?path=/story/ui-components-light-code-editor--feature-showcase`

## 5. Toast Package

<iframe
  title="Toast Package, live example"
  loading="lazy"
  src="https://storybook.editorakit.dev/?path=/story/ui-components-toast-notifications--toast-showcase&full=1"
  width="100%"
  height="760"
  style={{ border: '1px solid var(--ifm-toc-border-color)', borderRadius: '12px', background: '#fff' }}
></iframe>

Direct link: `https://storybook.editorakit.dev/?path=/story/ui-components-toast-notifications--toast-showcase`

## 6. Icons Catalog

<iframe
  title="Icons Catalog, live example"
  loading="lazy"
  src="https://storybook.editorakit.dev/?path=/story/ui-icons-catalog--all-icons&full=1"
  width="100%"
  height="760"
  style={{ border: '1px solid var(--ifm-toc-border-color)', borderRadius: '12px', background: '#fff' }}
></iframe>

Direct link: `https://storybook.editorakit.dev/?path=/story/ui-icons-catalog--all-icons`

## 7. UI React / UI Core Components

### Data Table

<iframe
  title="Data table, live example"
  loading="lazy"
  src="https://storybook.editorakit.dev/?path=/story/ui-datatable--users-table&full=1"
  width="100%"
  height="760"
  style={{ border: '1px solid var(--ifm-toc-border-color)', borderRadius: '12px', background: '#fff' }}
></iframe>

Direct link: `https://storybook.editorakit.dev/?path=/story/ui-datatable--users-table`

### Dialog

<iframe
  title="Dialog, live example"
  loading="lazy"
  src="https://storybook.editorakit.dev/?path=/story/ui-dialog--default&full=1"
  width="100%"
  height="620"
  style={{ border: '1px solid var(--ifm-toc-border-color)', borderRadius: '12px', background: '#fff' }}
></iframe>

Direct link: `https://storybook.editorakit.dev/?path=/story/ui-dialog--default`

## 8. Advanced App Showcase

The repository also includes a full advanced application example built with `@editora/ui-react`:

- **Hospital Management Showcase:** [`examples/hospital-management`](/docs/examples/hospital-management-showcase)

Run it locally when you want to evaluate components inside a realistic admin workflow instead of isolated Storybook stories.

```bash
cd examples/hospital-management
npm install
npm run dev
```

Local app URL:

```text
http://127.0.0.1:4180/
```

## If embeds do not load

- Open each direct link above in a new tab.
- Confirm `https://storybook.editorakit.dev/` is reachable from your network.
- If needed, run Storybook locally and replace the host with your local URL.

## Related pages

- Capability checklist: `/docs/examples/capabilities-playground`
- Hospital showcase: `/docs/examples/hospital-management-showcase`
- React editor reference: `/docs/editor/react`
- Web component editor reference: `/docs/editor/web-component`
