# @editora/link-checker

Link checker for the [Editora](https://docs.editorakit.dev/) rich text editor.

A panel beside the text lists the links that do not work, marks them in the document and helps fix them.

- Finds missing and mistyped addresses (`htp://`, `www.example.com`), `#name` links to nothing, links that only work on the writer's computer, incomplete email addresses and links that run code
- Offers the address the writer most likely meant, and fixes every link that has the same mistake at once; each fix is one undo step
- With a small endpoint on your server, also finds pages that are gone, sites that do not exist, and pages that moved
- Never changes the document to mark a problem
- Labels for other languages

## Install

```bash
npm install @editora/link-checker
```

The plugin is also in `@editora/plugins` (`import { LinkCheckerPlugin } from '@editora/plugins'`). The server part is only in this package.

## Use

```tsx
import { EditoraEditor } from '@editora/react';
import { HistoryPlugin, LinkPlugin } from '@editora/plugins';
import { LinkCheckerPlugin } from '@editora/link-checker';

const plugins = [HistoryPlugin(), LinkPlugin(), LinkCheckerPlugin({ check: '/api/check-links' })];

export function Editor() {
  return <EditoraEditor plugins={plugins} />;
}
```

With the web component, a `linkChecker` toolbar item loads it:

```html
<editora-editor toolbar-items="undo redo | link | linkChecker"></editora-editor>
```

## Visiting the addresses

A web page may not look at other sites, so this part runs on your server (Node 18 or later):

```ts
// app/api/check-links/route.ts (Next.js)
import { createLinkCheckHandler } from '@editora/link-checker/server';

const check = createLinkCheckHandler();

export async function POST(request: Request) {
  // Check here that the user is signed in: this visits addresses for whoever may call it.
  return check(request);
}
```

It does not visit private networks or unusual ports, also not through a redirect or a name that points there. Without `check`, addresses are read but not visited.

## Options

| Option | Default | |
| --- | --- | --- |
| `check` | none | The address of your endpoint, or a function `(urls, { signal }) => Promise<results>` |
| `baseUrl` | none | Where the document will be published, so addresses such as `/pricing` are visited too |
| `labels` | English | Text for other languages |

## Commands

`toggleLinkChecker` opens and closes the panel.

## From your own code

```ts
import { findLinkIssues } from '@editora/link-checker';

const issues = findLinkIssues(element); // [{ link, href, kind, suggestion }]
```

Full guide: [Link Checker Plugin](https://docs.editorakit.dev/docs/plugins/link-checker).

## License

MIT
