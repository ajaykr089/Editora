---
title: Web Component Editor
description: "Dedicated capability reference for the editora-editor custom element including attributes, runtime API, events, and multi-instance patterns."
keywords: ["web component", "custom element", "editora-editor", "attributes", "runtime api"]
---

# Web Component Editor

Dedicated capability reference for the `editora-editor` custom element including attributes, runtime API, events, and multi-instance patterns.

## Installation

```bash
npm i @editora/core @editora/plugins @editora/themes
```

## Load the bundle

### Full bundle (recommended for broad plugin coverage)

It includes every plugin, but each one is fetched only when an editor on the page uses it.

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/@editora/core/dist/webcomponent.js"></script>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@editora/core/dist/webcomponent.min.css" />
```

### Core bundle (lighter)

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/@editora/core/dist/webcomponent-core.js"></script>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@editora/core/dist/webcomponent-core.min.css" />
```

## Which plugins load

List the plugins you want in `plugins`, separated by spaces: only those load.

Without a `plugins` attribute, the editor loads a small default set: `bold`, `italic`, `underline`, `strikethrough`,
`clearFormatting`, `heading`, `blockquote`, `list`, `link`, `table` and `history`. A page with nothing but the tag
loads about 100 KB gzipped of JavaScript (December 2026). Before `@editora/core` 1.1.0, a bare tag loaded every plugin, about 437 KB.

The editor also loads any other plugin the page asks for:

- a toolbar item: `toolbar-items="undo redo | bold italic | fontSize textColor | insertImage"` also loads `fontSize`,
  `textColor` and `image`;
- an entry under `pluginConfig`, such as `pluginConfig: { mentions: { ... } }`;
- `accessibility: { checker: true }`, which loads `a11yChecker`;
- a plugin you registered yourself, or loaded with `EditoraPlugins.loadPlugins()`.

To get every plugin, as a bare tag did before 1.1.0, ask for all of them:

```html
<editora-editor plugins="all"></editora-editor>
```

`all` can be combined with other names, as in `plugins="all collaboration"`. It never includes `collaboration` on its
own, because that plugin sends the document to a server. It loads only when you name it in `plugins` or configure it
under `pluginConfig`. Even then it stays off until you give it your own `websocketUrl` or a `provider`.

## Configuration priority

Config resolution order:

1. JS runtime config (`setConfig(...)`) - highest priority
2. Element attributes
3. Editor defaults

## Capability matrix

| Capability | Web component surface |
| --- | --- |
| Plugin loading | `plugins="bold italic link"`, `plugins="all"`, or leave it out for [the default set](#which-plugins-load) |
| Toolbar layout | `toolbar-items="..."`, `toolbar-floating`, `toolbar-sticky` |
| Theme scope | `theme="light\\|dark\\|custom"` |
| Readonly mode | `readonly="true\\|false"` |
| Placeholder | `placeholder="..."` |
| Status metrics | `statusbar="true"` |
| Autosave | `autosave` JSON object or flattened autosave attributes |
| Security sanitization | `security` JSON object or flattened security attributes |
| Accessibility | `accessibility` JSON object or flattened accessibility attributes |
| Performance tuning | `performance` JSON object or flattened performance attributes |
| Language direction | `language` JSON object |
| Spellcheck provider | `spellcheck.provider='browser\\|local\\|api'` |

## Complete attribute reference

### Core attributes

| Attribute | Type | Notes |
| --- | --- | --- |
| `height`, `width` | `number \| string` | Editor dimensions |
| `readonly`, `disabled` | `boolean` | Interaction restrictions |
| `theme` | `string` | Theme class scope (`editora-theme-*`) |
| `placeholder` | `string` | Empty content hint |
| `autofocus` | `boolean` | Focus on mount |
| `plugins` | `string` | Space-separated plugin IDs. `all` loads every plugin; leave it out for [the default set](#which-plugins-load) |
| `toolbar` | `boolean \| object \| string` | Toolbar enable/config |
| `toolbar-items` | `string` | Toolbar item layout string |
| `toolbar-floating` | `boolean` | Enable floating toolbar behavior |
| `toolbar-sticky` | `boolean` | Sticky main toolbar |
| `menubar` | `boolean \| object` | Deprecated: the editor renders no menu bar, so this has no effect |
| `statusbar` | `boolean \| object` | Statusbar config |

### Runtime/operational attributes

| Attribute | Type | Notes |
| --- | --- | --- |
| `autosave` | `boolean \| object` | Autosave config object |
| `autosave-enabled`, `autosave-interval-ms`, `autosave-storage-key`, `autosave-provider`, `autosave-api-url` | flattened attrs | Autosave bridge fields |
| `accessibility` | `object` | ARIA/keyboard/checker config |
| `accessibility-enable-aria`, `accessibility-keyboard-navigation`, `accessibility-checker` | flattened attrs | Accessibility bridge fields |
| `performance` | `object` | Performance tuning config |
| `performance-debounce-input-ms`, `performance-viewport-only-scan` | flattened attrs | Performance bridge fields |
| `language` | `string \| object` | Locale/direction |
| `language-locale`, `language-direction` | flattened attrs | Language bridge fields |
| `spellcheck` | `boolean \| object` | Spellcheck provider config |
| `spellcheck-enabled`, `spellcheck-provider`, `spellcheck-api-url` | flattened attrs | Spellcheck bridge fields |
| `context-menu` | `boolean \| object` | `false` or `{ "enabled": false }` blocks the browser's right-click menu; the default leaves it alone (the editor draws no menu of its own) |
| `context-menu-enabled` | `boolean` | Flattened form of `context-menu`: `false` blocks the browser's right-click menu |
| `paste` | `object` | Paste handling config |
| `paste-clean`, `paste-keep-formatting`, `paste-convert-word` | flattened attrs | Paste bridge fields |
| `security` | `object` | Security sanitization config |
| `security-sanitize-on-paste`, `security-sanitize-on-input` | flattened attrs | Security bridge fields |

## In a form

From `@editora/core` 1.5.0, `<editora-editor>` is a form field, like a `<textarea>`. Give it a `name` and it sends its
HTML with the form it is in:

```html
<form method="post" action="/posts">
  <editora-editor name="body" required aria-label="Post" aria-describedby="body-error"></editora-editor>
  <p id="body-error" hidden>Write something before saving.</p>
  <button>Save</button>
</form>
```

| Attribute or member | What it does |
| --- | --- |
| `name` | The form field name; the editor's HTML is its value |
| `required` | An empty editor stops the form from being sent |
| `value` | The HTML, as on a `<textarea>` (read and write) |
| `form`, `validity`, `validationMessage` | As on a native field |
| `checkValidity()`, `reportValidity()` | As on a native field |
| `aria-describedby`, `aria-invalid` | Passed to the editable area, so a screen reader reads your hint or error |
| `aria-labelledby` | Names the editable area from a visible label, such as your form's own label (1.5.1). An `aria-label` on the element wins over it |

A form reset puts back the content the editor started with, and a disabled `<fieldset>` disables the editor.
`new FormData(form)` includes the editor's HTML, so the same code reads it and the native fields.

## Runtime API

### Direct element methods

| Method | Signature |
| --- | --- |
| `getContent` | `() => string` |
| `setContent` | `(html: string) => void` |
| `execCommand` | `(name: string, value?: any) => boolean` |
| `focus` | `() => void` |
| `blur` | `() => void` |

### Rich API object

Use `editorElement.getAPI()` to access:

- `getContent`, `setContent`, `execCommand`
- `focus`, `blur`, `destroy`
- `on(event, handler)`
- `getConfig()`
- `setReadonly(readonly: boolean)`

### Runtime config updates

```html
<editora-editor id="editorA"></editora-editor>
<script>
  const editor = document.getElementById("editorA");
  editor.setConfig({
    theme: "dark",
    toolbar: { items: "undo redo | bold italic underline", floating: true, sticky: true, showMoreOptions: false },
    autosave: { enabled: true, intervalMs: 5000, storageKey: "doc-a", provider: "localStorage" },
    security: { sanitizeOnPaste: true, sanitizeOnInput: true },
    accessibility: { enableARIA: true, keyboardNavigation: true, checker: false },
    performance: { debounceInputMs: 120, viewportOnlyScan: true },
  });
</script>
```

## Events

| Event | Detail | Trigger |
| --- | --- | --- |
| `editor-ready` | `api object` | Editor initialized |
| `content-change` | `html payload` | Once per change: after typing pauses, or on blur if the change was not reported yet |
| `editor-focus` | none | Content receives focus |
| `editor-blur` | none | Content loses focus |
| `editor-destroy` | none | Instance teardown |

## Live example

The element on this page is the real `<editora-editor>`. The listener shows the `content-change` event; type, pause,
and the HTML appears below.

```tsx live
function WebComponentDemo() {
  const ref = React.useRef(null);
  const [html, setHtml] = React.useState('');

  React.useEffect(() => {
    const editor = ref.current;
    const onChange = () => setHtml(editor.getContent());
    editor.addEventListener('content-change', onChange);
    return () => editor.removeEventListener('content-change', onChange);
  }, []);

  return (
    <>
      <editora-editor
        ref={ref}
        plugins="heading bold italic underline list link history"
        toolbar-items="undo redo | heading | bold italic underline | bullist numlist | link"
        statusbar="true"
        placeholder="Write something, then pause..."
      ></editora-editor>
      <pre style={{ marginTop: 12, whiteSpace: 'pre-wrap' }}>{html || 'No content-change event yet'}</pre>
    </>
  );
}
```

## Dedicated capability demo

```html
<editora-editor
  id="editorA"
  theme="light"
  plugins="bold italic underline strikethrough textColor backgroundColor fontSize history checklist"
  toolbar-items="undo redo | bold italic underline strikethrough | textColor backgroundColor fontSize | bullist numlist checklist"
  toolbar-floating="true"
  toolbar-sticky="true"
  statusbar="true"
  placeholder="Editor A..."
  autosave='{"enabled":true,"intervalMs":5000,"storageKey":"doc-a"}'
  security='{"sanitizeOnPaste":true,"sanitizeOnInput":true}'
  accessibility='{"enableARIA":true,"keyboardNavigation":true,"checker":false}'
  performance='{"debounceInputMs":120,"viewportOnlyScan":true}'
></editora-editor>

<editora-editor
  id="editorB"
  theme="dark"
  plugins="bold italic link table spellCheck comments"
  toolbar-items="undo redo | bold italic link table | spellCheck comments"
  statusbar="true"
  placeholder="Editor B..."
></editora-editor>
```

## Multi-instance production checks

- Clicking toolbar in editor A never opens/mounts panel in editor B.
- Closing panel in one editor does not toggle same panel in another editor.
- Status bar updates only for active editor.
- Spellcheck/comments sidebars are mounted to the clicked editor container.
- Theme of dialogs and sidebars follows local editor theme.

## Related page

- React wrapper capabilities: `/docs/editor/react`
- Side-by-side capabilities playground: `/docs/examples/capabilities-playground`
- Embedded live demos: `/docs/examples/live-examples`
