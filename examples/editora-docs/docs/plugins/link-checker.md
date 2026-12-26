---
title: Link Checker Plugin
description: A panel that finds links that do not work, marks them in the text and helps fix them. With a small endpoint on your server it also finds pages that are gone.
keywords: [editora, plugins, link checker, broken links, dead links, rich text editor]
---

# Link Checker Plugin

A panel beside the text lists the links that do not work and marks them in the document. Choose one to go to it, then fix its address or remove the link.

## Installation and Import

```ts
import { LinkCheckerPlugin } from "@editora/plugins";
// or: import { LinkCheckerPlugin } from "@editora/plugins/link-checker";
// or: import { LinkCheckerPlugin } from "@editora/link-checker";
```

## Usage

```tsx
import { EditoraEditor } from "@editora/react";
import { HistoryPlugin, LinkCheckerPlugin, LinkPlugin } from "@editora/plugins";

const plugins = [HistoryPlugin(), LinkPlugin(), LinkCheckerPlugin()];

export function Editor() {
  return <EditoraEditor plugins={plugins} />;
}
```

With the web component, add `linkChecker` to the toolbar and the plugin loads with it:

```html
<editora-editor toolbar-items="undo redo | link | linkChecker"></editora-editor>
```

## What it finds in the document

| Problem | For example |
| --- | --- |
| No address | An empty link, or only `#` |
| Not a complete web address | `htp://example.com`, `www.example.com`, `https://example` |
| Nothing in the document has this name | `#prices` with no heading or anchor called `prices` |
| Only works on the writer's own computer or network | `file:///C:/plan.docx`, `http://localhost:3000` |
| Incomplete email address or phone number | `mailto:ava@example` |
| Runs code instead of opening a page | `javascript:…` |

When it is clear what the writer meant, the panel offers that address. Links with the same mistake are listed once and fixed together, as one undo step. Merge tags such as `{{url}}` are left alone.

## Finding pages that are gone

A web page may not look at other sites, so visiting addresses is a job for your server. `@editora/link-checker/server` does it, on Node 18 or later:

```bash
npm install @editora/link-checker
```

```ts
// app/api/check-links/route.ts (Next.js)
import { createLinkCheckHandler } from "@editora/link-checker/server";

const check = createLinkCheckHandler();

export async function POST(request: Request) {
  // Check here that the user is signed in: this visits addresses for whoever may call it.
  return check(request);
}
```

```ts
LinkCheckerPlugin({ check: "/api/check-links", baseUrl: "https://example.com/blog/" });
```

With Express, call `checkLinks` yourself:

```ts
import { checkLinks } from "@editora/link-checker/server";

app.post("/api/check-links", express.json(), async (req, res) => {
  res.json({ results: await checkLinks(req.body.urls) });
});
```

The panel then also reports:

- **Broken:** the page was not found, there is no site with this name, the site does not accept connections, or its certificate is not valid.
- **Moved:** the page has a new permanent address, which one click puts in place.
- **Could not be checked:** the site was too slow, had a problem of its own, or does not let programs look. Open such a link yourself; it may be fine.

### Safety

An endpoint that visits any address could be used to look inside your network. This one does not visit private or local addresses, or ports other than the usual ones, and checks that again after each redirect and for the address a name points to. Still, let only signed-in users call it, and limit how often.

### Server options

`createLinkCheckHandler` and `checkLinks` take:

| Option | Default | What it does |
| --- | --- | --- |
| `timeout` | `8000` | Milliseconds to wait for one site. |
| `concurrency` | `8` | Addresses visited at the same time. |
| `max` | `100` | The most addresses in one call. |
| `allowPrivateNetworks` | `false` | Also visit private networks and any port, for an intranet. |
| `userAgent` | a name of its own | How the checker introduces itself to sites. |

## Config Options

| Option | Default | What it does |
| --- | --- | --- |
| `check` | none | The address of your endpoint, or a function that takes the addresses and returns the results. Without it, addresses are read but not visited, and the panel says so. |
| `baseUrl` | none | Where the document will be published, so addresses such as `/pricing` are visited too. |
| `labels` | English | Text for other languages. |

With a function, the results can come from anywhere:

```ts
LinkCheckerPlugin({
  check: async (urls, { signal }) => {
    const response = await fetch("/my/links", { method: "POST", body: JSON.stringify(urls), signal });
    return response.json(); // [{ url, status: "ok" | "broken" | "moved" | "unknown", reason, location }]
  },
});
```

## Command Matrix

| Action | Command | Shortcut | Toolbar |
| --- | --- | --- | --- |
| Open or close the panel | `toggleLinkChecker` | | `Link checker` |
| Close the panel | | `Esc` | |

## From your own code

`findLinkIssues` finds the same problems in any element, for a check before you publish:

```ts
import { findLinkIssues } from "@editora/plugins/link-checker";

const issues = findLinkIssues(content);
issues.forEach(({ href, kind, suggestion }) => console.log(kind, href, suggestion));
```

## Behavior

- Problems are marked with the CSS Custom Highlight API, so the document's HTML does not change. In browsers without it the panel still lists them.
- Links that a table of contents writes by itself, and text deleted by a tracked change, are not checked.
