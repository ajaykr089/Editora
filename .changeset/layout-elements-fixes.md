---
"@editora/ui-core": patch
---

Fixes for `ui-box`, `ui-flex`, `ui-grid`, `ui-masonry-grid` and `ui-placement-grid`:

- **Security:** a responsive attribute value (the JSON form, such as `gap='{"md":"…"}'`) was written into the element's stylesheet unchecked, so a value containing `</style>` could add markup and run script. This mattered wherever an app passes user data into these attributes. Values that could end the declaration, the rule or the stylesheet are now dropped.
- Responsive values for `sm`, `md`, `lg` and `xl` never applied: the rules used `var(--ui-breakpoint-*)` inside `@media`, which browsers ignore. They now use the theme's breakpoint widths (`createTheme({ breakpoints })`) or the defaults of 640, 768, 1024 and 1280px.
- `align="center"` also centred the text inside in Chrome, which treats the HTML `align` attribute as a legacy text-align hint. The elements now keep the inherited text alignment.
- `ui-container` no longer labels its inner wrapper `role="group"` with `aria-label="Container"`. Screen readers announced "Container, group" around every page that used it, though a width wrapper is not a group.
