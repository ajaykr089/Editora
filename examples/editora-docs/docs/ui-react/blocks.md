---
title: "Blocks"
description: "Ready-made page sections (sign-in, profile settings, dashboard, app shell, chat) to copy into your app and edit."
sidebar_label: "Blocks"
---

# Blocks

Blocks are whole page sections built from `@editora/ui-react` components. You copy one into your project and it becomes your code: change the layout, the copy, the fields.

```bash
npx @editora/cli add block-login
```

```text
Copied block-login into src/components/editora
  + src/components/editora/blocks/block-login.tsx
They need @editora/ui-react: npm install @editora/ui-react
Use it: import { LoginBlock } from './src/components/editora/blocks/block-login';
```

| Block | What it is | Component |
| --- | --- | --- |
| `block-login` | A sign-in card: email and password, remember me, Google and GitHub buttons, links to sign up and reset. `onSubmit`, `onProvider`, `error`. | `LoginBlock` |
| `block-settings-profile` | A profile page: avatar, name, email, bio, time zone, a preference switch, and the account details as a data list. `defaultValues`, `onSave`. | `SettingsProfileBlock` |
| `block-dashboard` | An overview: four metric cards, a revenue chart and recent activity. `metrics`, `revenue`, `activity`. | `DashboardBlock` |
| `block-app-shell` | A layout: side navigation (a drawer below 768px, opened from the header), header and main region, with landmarks and a skip link. `title`, `nav`, `current`, `user`, `children`. | `AppShellBlock` |
| `block-chat` | A chat: the transcript (follows streamed answers, anchors each question) and a composer with attachments; Enter sends, Shift+Enter adds a line. `messages`, `streaming`, `onSend`, `height`. | `ChatBlock` |
| `block-signup` | A sign-up card: name, email and password with a live strength hint, terms checkbox, link to sign in. `onSubmit`, `error`. | `SignupBlock` |
| `block-pricing` | A pricing section: three plans, a monthly/yearly switch, feature lists and a highlighted plan. `plans`, `currency`, `onChoose`. | `PricingBlock` |
| `block-orders` | An orders table (a real `<table>`): search, a status filter, status badges, row actions and pagination. `orders`, `pageSize`, `currency`, `onOpen`. | `OrdersBlock` |
| `block-checkout` | A checkout page: contact and shipping details, delivery options, and an order summary beside it. `lines`, `currency`, `onSubmit`. | `CheckoutBlock` |
| `block-team` | Team members: invite by email with a role, the member list with role selects and removal. `members`, `onInvite`, `onRoleChange`, `onRemove`. | `TeamBlock` |
| `block-faq` | Frequently asked questions in an accordion, with a contact link. `title`, `items`, `contactHref`. | `FaqBlock` |
| `block-empty-state` | What a list shows before it has content: an illustration, what is missing, and the first actions. `title`, `description`, `actionLabel`, `onAction`. | `EmptyStateBlock` |
| `block-not-found` | A 404 page: what happened, a site search, and links back to safe places. `homeHref`, `links`, `onSearch`. | `NotFoundBlock` |

## Writing apps

These blocks put the rich text editor to work: a document page, a notes app, a CMS post editor, an email composer,
and Word import and export. Each one imports the editor's stylesheets itself, and the CLI installs what it needs
(`@editora/react`, `@editora/plugins`, `@editora/themes`, and `@editora/email-html` or `@editora/docx` where used).

```bash
npx @editora/cli add block-post-editor
```

| Block | What it is | Component |
| --- | --- | --- |
| `block-document-editor` | A document page: an editable title, the editor with a full toolbar and Markdown shortcuts, a word count with reading time, and autosave (Ctrl/Cmd+S saves now). `defaultValue`, `onSave`, `autosaveDelay`. | `DocumentEditorBlock` |
| `block-notes` | A notes app: notes listed newest first with a search, the open note in the editor, saved as you type to `localStorage` (or only to `onChange`). `storageKey`, `defaultNotes`, `onChange`. | `NotesBlock` |
| `block-post-editor` | A CMS post editor: title, an address that follows the title until you edit it, excerpt and body, with status (draft, scheduled, published), publish time and tags beside them, checked before saving. `defaultValue`, `onSave`. | `PostEditorBlock` |
| `block-email-composer` | An email composer: recipients, subject, preview text and the message, a preview of the email-safe HTML (from `@editora/email-html`) with what email clients will not show, and the HTML and text parts handed to `onSend`. `onSend`, `defaultTo`, `defaultSubject`, `defaultBody`. | `EmailComposerBlock` |
| `block-docx` | Word in and out: open or drop a `.docx` file onto the editor, edit it, download it as `.docx` (with `@editora/docx`), with a short report when something did not come through. Files never leave the browser. `defaultValue`, `defaultFileName`, `onChange`. | `DocxBlock` |

The page sections above have no dependencies besides `react` and `@editora/ui-react`. Every block works in light and dark themes, and the page sections are axe-clean. Add `--js` for a `.jsx` file instead of TypeScript, and `--dir` to put it somewhere else. Running the command again updates a block you have not changed and keeps one you have (see [CLI](../reference/cli)).
