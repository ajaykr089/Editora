---
title: "Build a custom rich text editor plugin"
sidebar_label: "Custom plugins"
description: "Step-by-step tutorial: write your own plugin for a React or JavaScript rich text editor, with a toolbar button, shortcut, dropdown, dialog and undo."
image: /img/social/custom-plugins.png
image_alt: "Build a custom rich text editor plugin: an editor whose toolbar has a Callout menu and whose text has a warning callout"
published: "2026-03-02"
keywords: [custom rich text editor plugin, react rich text editor custom button, wysiwyg editor plugin tutorial, add toolbar button to editor, custom editor command, editora plugin]
---

# Build a custom rich text editor plugin

A plugin adds something of your own to the editor: a toolbar button, a keyboard shortcut, a block your product needs. In Editora a plugin is a plain object, so there's nothing to register and no build step.

This tutorial builds three small plugins, each adding one new idea:

1. **Insert today's date**: a button, a shortcut and undo.
2. **Callout**: a dropdown that puts paragraphs in a colored box.
3. **Ticket link**: a dialog that asks for a number first.

They work the same in the React editor and in the `<editora-editor>` web component. Every example was tested on 28 December 2026 in Chrome, Firefox and Safari's engine, with `@editora/core` 1.10.0, `@editora/react` 1.6.0 and `@editora/plugins` 1.12.0.

## Try the result

Click in a paragraph, then choose a callout from the toolbar. Undo takes it back.

```tsx live
function CustomPluginDemo() {
  const plugins = React.useMemo(() => {
    const setCallout = (tone, context) => {
      const content = context.contentElement;
      const selection = window.getSelection();
      if (!selection.rangeCount) return false;
      const range = selection.getRangeAt(0);
      const block = [...content.children].find((el) => range.intersectsNode(el));
      if (!block) return false;

      const { anchorNode, anchorOffset } = selection;
      const before = content.innerHTML;
      if (block.matches(".callout")) {
        if (tone === "none") block.replaceWith(...block.childNodes);
        else block.dataset.tone = tone;
      } else if (tone !== "none") {
        const callout = document.createElement("div");
        callout.className = "callout";
        callout.dataset.tone = tone;
        block.before(callout);
        callout.append(block);
      }
      window.execEditorCommand("recordDomTransaction", content, before, content.innerHTML);
      content.dispatchEvent(new Event("input", { bubbles: true }));
      selection.collapse(anchorNode, anchorOffset);
      return true;
    };

    const CalloutPlugin = () => ({
      name: "callout",
      toolbar: [
        {
          label: "Callout",
          command: "setCallout",
          type: "dropdown",
          options: [
            { label: "Info", value: "info" },
            { label: "Warning", value: "warning" },
            { label: "No callout", value: "none" },
          ],
        },
      ],
      commands: { setCallout },
    });

    return [HistoryPlugin(), BoldPlugin(), CalloutPlugin()];
  }, []);

  return (
    <div>
      <style>{`
        .callout { margin: 1em 0; padding: .75em 1em; border-left: 4px solid #2f5bea; border-radius: 6px; background: rgb(47 91 234 / .1); }
        /* !important only because this docs site styles paragraphs too */
        .callout > :first-child { margin-top: 0 !important; }
        .callout > :last-child { margin-bottom: 0 !important; }
        .callout[data-tone="warning"] { border-color: #c77700; background: rgb(199 119 0 / .12); }
      `}</style>
      <EditoraEditor
        plugins={plugins}
        defaultValue={'<p>Restarting the server takes about a minute.</p><div class="callout" data-tone="warning"><p>Save your work first.</p></div><p>Then sign in again.</p>'}
      />
    </div>
  );
}
```

## What a plugin is made of

```ts
{
  // Unique among the plugins in the editor
  name: "insertDate",
  // What people click
  toolbar: [{ label: "Insert today's date", command: "insertDate" }],
  // What happens
  commands: { insertDate: () => true },
  // The same command from the keyboard
  keymap: { "Mod-Alt-Shift-e": "insertDate" },
}
```

The toolbar and the shortcuts only name a command. The command does the work, and it gets two arguments:

- `value`: what was chosen in a dropdown, or the shortcut's `params`. For a plain button it is `undefined`.
- `context`: the editor the command runs in. `context.contentElement` is the element people type in.

A command returns `true` when it did something and `false` when it did not. After `false`, a shortcut's key press is left to the browser.

## 1. Set up the project

If you don't have an editor yet, install one:

```bash
npm install @editora/react @editora/core @editora/plugins @editora/themes
```

Then add a small helper file that all three plugins use:

```ts title="src/plugins/change.ts"
export type EditorContext = { contentElement?: HTMLElement | null };

/** Runs an edit as one undo step, and tells the editor that its content changed. */
export function change(content: HTMLElement, edit: () => void) {
  const before = content.innerHTML;
  edit();
  // HistoryPlugin adds this function to the page. Without it, there is no undo to record.
  (window as any).execEditorCommand?.(
    "recordDomTransaction",
    content,
    before,
    content.innerHTML,
  );
  content.dispatchEvent(new Event("input", { bubbles: true }));
}

/** The selection, when it is inside this editor. */
export function selectionIn(content: HTMLElement): Range | null {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  return content.contains(range.commonAncestorContainer) ? range : null;
}
```

`change` is there because of undo. `HistoryPlugin` records typing by itself, but it can't see every change that code makes. In Chrome and Firefox that includes text inserted with `document.execCommand`. So the helper passes on the HTML from before and after the edit, and that becomes one undo step. The `input` event then tells the editor to report the new content, for example to `onChange`.

`selectionIn` makes sure the selection is in *this* editor, which matters when a page has more than one.

## 2. Your first plugin: insert today's date

```ts title="src/plugins/insertDate.ts"
import type { Plugin } from "@editora/core";
import { change, selectionIn, type EditorContext } from "./change";

export function InsertDatePlugin(): Plugin {
  return {
    name: "insertDate",
    toolbar: [
      {
        label: "Insert today's date",
        command: "insertDate",
        type: "button",
        icon: "📅",
      },
    ],
    commands: {
      insertDate: (_value?: unknown, context?: EditorContext) => {
        const content = context?.contentElement;
        if (!content || !selectionIn(content)) return false;

        const today = new Date().toLocaleDateString(undefined, {
          dateStyle: "long",
        });
        change(content, () => document.execCommand("insertText", false, today));
        return true;
      },
    },
    keymap: {
      "Mod-Alt-Shift-e": "insertDate",
    },
  };
}
```

- `label` is the button's tooltip and its name for screen readers. `icon` is what it shows: an emoji, or a string of SVG.
- `Mod` is Cmd on a Mac and Ctrl elsewhere. Check the [shortcut list](./keyboard-shortcuts.md) before you pick a key.

## 3. Add the plugin to the editor

### In React

```tsx title="src/Editor.tsx"
import { useState } from "react";
import { EditoraEditor } from "@editora/react";
import { BoldPlugin, HistoryPlugin } from "@editora/plugins";
import "@editora/themes/themes/default.css";
import "@editora/plugins/styles.css";
import { InsertDatePlugin } from "./plugins/insertDate";

// Outside the component, so the list is not rebuilt on every render.
const plugins = [HistoryPlugin(), BoldPlugin(), InsertDatePlugin()];

export function Editor() {
  const [html, setHtml] = useState("<p>Written on </p>");
  return <EditoraEditor plugins={plugins} value={html} onChange={setHtml} />;
}
```

### In plain JavaScript, Vue, Angular or Svelte

Pass the plugin to the web component with `setConfig`. Built-in plugins go in the same list, by name:

```html
<editora-editor><p>Written on </p></editora-editor>
```

```js
import "@editora/core/webcomponent";
import "@editora/themes/themes/default.css";
import { InsertDatePlugin } from "./plugins/insertDate";

const editor = document.querySelector("editora-editor");
editor.setConfig({ plugins: ["history", "bold", InsertDatePlugin()] });
```

The button appears after the others, in the order of the list. Click it, then press Undo: the date goes away in one step.

## 4. Add a block with a dropdown: callouts

A button always does the same thing. A `dropdown` passes the chosen option's `value` to the command, so one command covers "Info", "Warning" and "No callout".

```ts title="src/plugins/callout.ts"
import type { Plugin } from "@editora/core";
import { change, selectionIn, type EditorContext } from "./change";

function setCallout(tone = "info", context?: EditorContext): boolean {
  const content = context?.contentElement;
  const range = content && selectionIn(content);
  if (!range) return false;

  // The paragraphs, headings and lists that the selection touches.
  const blocks = [...content.children].filter((block) =>
    range.intersectsNode(block),
  );
  const callouts = blocks.filter((block) => block.matches(".callout"));
  if (!blocks.length || (tone === "none" && !callouts.length)) return false;

  // Moving a paragraph loses the selection, so keep both ends of it.
  const selection = window.getSelection()!;
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;

  change(content, () => {
    if (tone !== "none") {
      const callout = document.createElement("div");
      callout.className = "callout";
      callout.dataset.tone = tone;
      blocks[0].before(callout);
      callout.append(
        ...blocks.flatMap((block) =>
          callouts.includes(block) ? [...block.childNodes] : [block],
        ),
      );
    }
    // Takes the old callouts away and leaves what is still in them.
    callouts.forEach((old) => old.replaceWith(...old.childNodes));
  });

  if (anchorNode && focusNode) {
    selection.setBaseAndExtent(
      anchorNode,
      anchorOffset,
      focusNode,
      focusOffset,
    );
  }
  return true;
}

export function CalloutPlugin(): Plugin {
  return {
    name: "callout",
    toolbar: [
      {
        label: "Callout",
        command: "setCallout",
        type: "dropdown",
        options: [
          { label: "Info", value: "info" },
          { label: "Warning", value: "warning" },
          { label: "No callout", value: "none" },
        ],
      },
    ],
    commands: { setCallout },
    keymap: {
      "Mod-Alt-Shift-o": { command: "setCallout", params: "info" },
    },
  };
}
```

Three things here are useful in any plugin that changes blocks:

- **Find the blocks.** Paragraphs, headings and lists are the direct children of the content element.
- **Keep the selection.** Moving an element drops the selection, so the command saves both ends and puts them back. People can keep typing.
- **Handle a second click.** Choosing "Warning" in an "Info" callout changes it, instead of putting one box inside another.

The shortcut has an argument too: `{ command: "setCallout", params: "info" }`.

### Style it

```css title="src/plugins/callout.css"
.callout {
  margin: 1em 0;
  padding: 0.75em 1em;
  border-left: 4px solid #2f5bea;
  border-radius: 6px;
  background: rgb(47 91 234 / 0.1);
}
.callout > :first-child {
  margin-top: 0;
}
.callout > :last-child {
  margin-bottom: 0;
}
.callout[data-tone="warning"] {
  border-color: #c77700;
  background: rgb(199 119 0 / 0.12);
}
```

The see-through backgrounds work on light and dark themes. Load this file wherever you show the saved content as well, not only next to the editor.

### Use HTML the editor keeps

The editor cleans the HTML it loads and saves, and removes tags it doesn't know. That's why the callout is a `div` with a class, not an `<aside>` or a `<callout>`. These are safe to use:

- **Blocks:** `p`, `h1` to `h6`, `ul`, `ol`, `li`, `blockquote`, `pre`, `table`, `figure`, `figcaption`, `div`, `section`, `hr`
- **Inline:** `strong`, `em`, `u`, `s`, `code`, `sub`, `sup`, `span`, `a`, `img`
- **Attributes on any of them:** `class`, `style`, `id`, `data-*`, `aria-*`, `role`, `dir`, `lang`

## 5. Ask a question first: a ticket link

Some commands need an answer before they can do anything. A dialog takes the focus away from the editor, so save the selection before it opens and restore it after it closes.

```ts title="src/plugins/ticketLink.ts"
import type { Plugin } from "@editora/core";
import { change, selectionIn, type EditorContext } from "./change";

function askForTicket(): Promise<string | null> {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.innerHTML = `
      <form method="dialog">
        <label>Ticket number <input name="ticket" inputmode="numeric" pattern="[0-9]+" required></label>
        <button value="insert">Insert</button>
        <button value="cancel" formnovalidate>Cancel</button>
      </form>`;
    dialog.addEventListener("close", () => {
      const number = dialog.querySelector("input")!.value;
      dialog.remove();
      resolve(dialog.returnValue === "insert" ? number : null);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

export function TicketLinkPlugin({ baseUrl }: { baseUrl: string }): Plugin {
  return {
    name: "ticketLink",
    toolbar: [
      {
        label: "Link a ticket",
        command: "insertTicketLink",
        type: "button",
        icon: "🎫",
      },
    ],
    commands: {
      insertTicketLink: async (_value?: unknown, context?: EditorContext) => {
        const content = context?.contentElement;
        // The dialog takes the focus, so keep a copy of where the caret was.
        const range = content && selectionIn(content)?.cloneRange();
        if (!range) return false;

        const number = await askForTicket();

        const selection = window.getSelection()!;
        content.focus();
        selection.removeAllRanges();
        selection.addRange(range);
        if (!number) return false;

        const link = document.createElement("a");
        link.href = baseUrl + encodeURIComponent(number);
        link.textContent = `#${number}`;
        change(content, () => {
          range.deleteContents();
          range.insertNode(link);
        });
        selection.collapse(
          link.parentNode,
          [...link.parentNode!.childNodes].indexOf(link) + 1,
        );
        return true;
      },
    },
  };
}
```

This one takes an option, so each app can use its own address:

```ts
TicketLinkPlugin({ baseUrl: "https://example.com/tickets/" });
```

- The browser's `<dialog>` keeps the focus inside, closes on Escape and works with screen readers.
- Cancel puts the caret back where it was.
- The link is built with `textContent` and `encodeURIComponent`, so nothing people type can turn into HTML.

## Check your plugin

- **Undo and redo** take the change back and bring it back, one step each.
- **Typing** still works right after the command, without another click.
- **Saving and loading** keeps the result: put the saved HTML in a new editor.
- **Two editors on one page:** the command changes only the one you're in.
- **Keyboard only:** you can reach the button with Tab, and answer and close a dialog.
- **Light and dark themes** are both readable.

## When something doesn't work

| What you see | Why | What to do |
| --- | --- | --- |
| Undo skips the change | The edit was not recorded | Make the edit inside `change`, and load `HistoryPlugin` |
| `onChange` is not called | The editor doesn't know about the edit | Send the `input` event, as `change` does |
| The block is gone after saving | Its tag is not in the allowed list | Use a `div` or `span` with a class |
| Text lands in the wrong place after a dialog | The selection was lost | Save the range first and restore it, as in step 5 |
| The wrong editor changes | The code searches the whole page | Start from `context.contentElement` |
| The shortcut does nothing | The browser or another plugin uses it | A plugin later in the list wins; pick a free key |
| TypeScript: `type: string` is not assignable | The object has no type | Write `: Plugin` as the function's return type |

## Share it with other projects

To publish the plugin on npm, export the function and list `@editora/core` under `peerDependencies`, so the app and the plugin use the same copy. Ship the type declarations and the CSS file, and list the commands and shortcuts in the README.

## Reference

### Plugin fields

| Field | Required | What it does |
| --- | --- | --- |
| `name` | Yes | Identifies the plugin. Two plugins in one editor can't share a name. |
| `commands` | No | Functions by name, called with `(value, context)` |
| `toolbar` | No | Buttons and dropdowns, in order |
| `keymap` | No | Keyboard shortcuts |
| `init` | No | Runs each time an editor starts using the plugin |
| `destroy` | No | Runs once for every `init`, when that editor stops using the plugin |

### Start and clean up

Most plugins need neither `init` nor `destroy`. Use them when a plugin adds something outside the editor, such as a listener on the page:

```ts title="src/plugins/askBeforeLeaving.ts"
import type { Plugin } from "@editora/core";

const askFirst = (event: BeforeUnloadEvent) => event.preventDefault();
let editors = 0;

/** Asks before the tab is closed, while there is an editor on the page. */
export function AskBeforeLeavingPlugin(): Plugin {
  return {
    name: "askBeforeLeaving",
    init: () => {
      editors += 1;
      if (editors === 1) window.addEventListener("beforeunload", askFirst);
    },
    destroy: () => {
      editors -= 1;
      if (editors === 0) window.removeEventListener("beforeunload", askFirst);
    },
  };
}
```

- `destroy` runs when the editor is removed from the page, when the React editor unmounts, when the plugin leaves the editor's list, and before `setConfig` builds the web component again.
- Several editors can share one plugin object. That's why the example counts them, and removes the listener only when the last one is gone.
- `destroy` gets `{ editorElement }`, the editor that is going away. Undo only what you did for that editor.

:::note
Editors call `destroy` from `@editora/core` 1.10.0 and `@editora/react` 1.6.0. Earlier versions never call it.
:::

### Toolbar items

| Field | What it does |
| --- | --- |
| `label` | The tooltip and accessible name. A dropdown shows it as its text. |
| `command` | The command to run |
| `type` | `"button"` or `"dropdown"` |
| `icon` | For a button: an emoji or a string of SVG |
| `options` | For a dropdown: `{ label, value }` for each choice |

### Keyboard shortcuts

The editor runs the `keymap` of every plugin it loads; a later plugin's key replaces an earlier one's. A key is written as modifiers and a key joined by `-`: `Mod` (Cmd on a Mac, Ctrl elsewhere), `Ctrl`, `Cmd`, `Alt`, `Shift`, then a character (`b`, `1`, `.`, `/`) or a key name (`Enter`, `Escape`, `ArrowLeft`, `F7`, `Space`). A value is:

- a command name: `"Mod-Shift-x": "toggleStrikethrough"`;
- a command with its argument: `"Mod-Shift-l": { command: "setTextAlignment", params: "left" }`;
- a function, called with the key event and the editor's context (`{ editorElement, contentElement }`). Return `false` when it did nothing, so the key is left to the browser.

Keep clear of keys the browser or the system keeps, such as Mod+T, Mod+N, Mod+W, and on a Mac Cmd+Option+D and Cmd+Option+I.

## Next steps

- [Plugin directory](../plugins/plugin-directory.md): check whether the plugin you need already exists.
- [Undo and redo](../plugins/history.md): how steps are grouped.
- [Keyboard shortcuts](./keyboard-shortcuts.md): every key the built-in plugins use.
- [Several editors on one page](./multi-instance.md)
- [Editor themes](./theming.md)
