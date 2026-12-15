---
"@editora/cli": minor
---

`editora add --write` (and `editora init --write`) adds the stylesheet imports to the app's entry file after the
install: src/main.tsx for Vite, app/layout.tsx or pages/_app.tsx for Next.js, app/root.tsx for Remix and React Router,
the frontmatter of src/layouts/Layout.astro for Astro. It shows each line it adds, only adds lines that are missing
(before the app's own stylesheet, so that still comes last), and changes nothing on a second run, a dry run or a failed
install. Without --write nothing changes, and the printed next steps now mention it.
