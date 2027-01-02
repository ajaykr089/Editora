Search for the size of a rich text editor and you find numbers from 20 KB to more than a megabyte, sometimes for the same one. Most of those numbers are correct. They answer different questions.

Here is what to ask, with measurements from our own editor as the example, the unflattering ones included.

## One editor, three sizes

Every time this site is built, the build measures the three editor presets on [the playground](/editor/). This is the result for the version you are looking at:

| Preset | Plugins | Added to the page, gzipped |
| --- | --- | --- |
| Essentials: headings, marks, lists, links, history | {{essentials.count}} | {{essentials.kb}} KB |
| Lite: adds tables, colours, images, checklists | {{lite.count}} | {{lite.kb}} KB |
| Everything: adds comments, track changes, math | {{full.count}} | {{full.kb}} KB |

It is the same editor each time. Only the imports differ. So "how big is Editora?" has no single answer, and the same goes for any editor made of plugins.

Notice also that Essentials is not small. Most of it is the core that every preset shares: selection, undo, the toolbar, cleaning of pasted HTML. Leaving out one more formatting button hardly changes the number. Leaving out a feature with its own engine, such as math, does.

## Five questions to ask about any number

**Is it compressed?** Files travel compressed with gzip or Brotli, which makes JavaScript roughly three to four times smaller. Compare gzipped with gzipped. For parsing time on a slow phone, the uncompressed size still counts.

**Does it include the styles?** Editors bring CSS for the toolbar, dialogs and content. Some figures leave it out.

**Does it include the framework?** Ours do not include React, because a React app has it already. If yours does not, add it.

**Which features are in it?** A figure for a bare core is honest, but nobody ships a bare core. Measure the features you need.

**What loads later?** A good editor fetches rare things, such as an emoji list, when someone opens them. Our figures count what loads at the start and not those later files.

## Measure it yourself

The only figure that matters is what the editor adds to your own app. You need two production builds.

1. Build your app without the editor and add up the gzipped size of the files that the page loads.
2. Add the editor with the plugins you will really use, and build again.
3. Subtract.

On a Mac or Linux, this prints the gzipped size of every script in a build folder:

```bash
for f in dist/assets/*.js; do
  echo "$(gzip -c "$f" | wc -c) $f"
done | sort -n
```

Then open the page with the browser's network panel, and check that only the files you expect are loaded. A build folder also holds files that most visitors never download.

## Why tree-shaking sometimes does nothing

Bundlers can leave out code that you do not import. In practice, three things stop them.

- **Importing everything by accident.** `import * as plugins` followed by a loop over the plugins keeps every one of them. Our "Everything" preset does that on purpose. Import by name instead.
- **Code that runs on import.** If a module registers itself when it loads, the bundler cannot prove that removing it is safe. Package authors can declare which files are safe with the `sideEffects` field.
- **One big entry file.** Some packages publish a single pre-built file that cannot be split well. Look for separate entry points, such as `@editora/plugins/lite`.

To find out quickly, import one plugin, build, and compare with importing ten. If the size hardly moves, tree-shaking is not working.

## Load the editor late

For most pages, *when* the editor loads matters more than how large it is. People read a page before they write on it.

Show the saved content as plain HTML first, then fetch the editor:

```tsx
import { lazy, Suspense } from "react";

const Editor = lazy(() => import("./Editor"));

export function Note({ html, editing }) {
  const saved = <div dangerouslySetInnerHTML={{ __html: html }} />;
  return editing ? (
    <Suspense fallback={saved}>
      <Editor initialHtml={html} />
    </Suspense>
  ) : (
    saved
  );
}
```

The `html` must be sanitised before it gets here. This site's home page works in this way: the text in its editor is ordinary HTML until the real editor has arrived.

Give the placeholder the same height as the editor with its toolbar, or the page will jump when they swap.

## How much is too much?

On an internal tool that people open once and use all day, 500 KB is fine. On a public page with a comment box that one visitor in a hundred uses, 100 KB at the start is hard to defend, and a plain `<textarea>` may be the better editor.

Choose the features first. Then measure them, load them late, and set a limit in your build so that the number cannot grow without someone noticing.
