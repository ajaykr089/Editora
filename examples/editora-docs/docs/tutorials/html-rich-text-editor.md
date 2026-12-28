---
title: "Add a rich text editor to an HTML form (Laravel, Django, Rails)"
description: "Add a free WYSIWYG editor to a plain HTML form from a CDN, with no build step. Works in Laravel Blade, Django, Rails, PHP and static pages."
sidebar_label: "HTML forms (Laravel, Django, Rails)"
sidebar_position: 7
keywords: [html rich text editor, wysiwyg editor cdn, laravel wysiwyg editor, django rich text editor, rails rich text editor, textarea replacement, editora]
---

# Add a rich text editor to an HTML form

For server-rendered apps, such as Laravel, Django, Rails, PHP or plain HTML, Editora loads from a CDN with two tags. There's no build step, no API key and no editor-load limit. The editor posts its HTML with the form like any other field.

Tested on 16 December 2026 with `@editora/core` 1.5.3 from jsDelivr.

## 1. Load the editor

In your page's `<head>`:

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@editora/core@1/dist/webcomponent.min.css">
<script type="module" src="https://cdn.jsdelivr.net/npm/@editora/core@1/dist/webcomponent.js"></script>
```

`@1` follows the latest 1.x release. For production, pin an exact version (such as `@editora/core@1.5.3`), so the page can't change under you.

## 2. Put it in your form

The editor sits where a `<textarea>` would. A hidden field carries its HTML when the form posts:

```html
<form method="post" action="/posts">
  <label for="title">Title</label>
  <input id="title" name="title" required>

  <span id="body-label">Post</span>
  <editora-editor
    id="body-editor"
    aria-labelledby="body-label"
    toolbar-items="undo redo | heading | bold italic underline | bullist numlist | link table"
    data-initial-content="<p>Hello!</p>"
  ></editora-editor>
  <input type="hidden" name="body" id="body-field">

  <button type="submit">Save</button>
</form>

<script type="module">
  const editor = document.getElementById("body-editor");
  const field = document.getElementById("body-field");
  field.value = editor.getAttribute("data-initial-content");
  editor.addEventListener("content-change", (event) => {
    field.value = event.detail.html;
  });
</script>
```

The toolbar's buttons don't submit the form; only your Save button does. Your server receives `body` as HTML.

## 3. In your framework

Put the saved HTML into `data-initial-content`, escaped for an HTML attribute. Each framework's normal output escaping does that.

**Laravel (Blade):**

```blade
<editora-editor id="body-editor" data-initial-content="{{ old('body', $post->body) }}"></editora-editor>
<input type="hidden" name="body" id="body-field">
```

**Django:**

```django
<editora-editor id="body-editor" data-initial-content="{{ form.body.value|default_if_none:'' }}"></editora-editor>
<input type="hidden" name="body" id="body-field">
```

**Rails (ERB):**

```erb
<editora-editor id="body-editor" data-initial-content="<%= @post.body %>"></editora-editor>
<%= hidden_field_tag "post[body]", @post.body, id: "body-field" %>
```

Add the CSRF field your framework expects (`@csrf`, `{% csrf_token %}`, or Rails' `form_with`), as for any form.

## 4. Clean the HTML on the server

A form field can contain anything. Sanitize `body` on the server before you save it or show it to others: for example HTML Purifier or `mews/purifier` in Laravel, `nh3` or `bleach` in Django, and `sanitize` or Rails' `sanitize` helper in Rails. See [Security and autosave](../guide/security-autosave.md).

## 5. Show it

Print the sanitized HTML on your page without escaping it, for example `{!! $post->body !!}` in Blade, `{{ post.body|safe }}` in Django and `<%= raw @post.body %>` in Rails. Readers don't need the editor's script.

## Options

- **More tools:** name them in `toolbar-items` (for example `fontSize textColor insertImage`), or load everything with `plugins="all"`. Each plugin is fetched only when an editor uses it.
- **Dark mode:** `theme="dark"`.
- **Several editors on one page:** give each one its own `id` and hidden field.
- **Everything else:** [web component reference](../editor/web-component/index.md).

## Next steps

- Using npm and a bundler instead of a CDN: `npm install @editora/core`, then `import "@editora/core/webcomponent"` and `import "@editora/core/webcomponent.css"`.
- [Build a custom plugin](../guide/custom-plugins.md): your own toolbar button, block or dialog.
- [Vue](./vue-rich-text-editor.md) and [Next.js](./nextjs-rich-text-editor.md) guides.
