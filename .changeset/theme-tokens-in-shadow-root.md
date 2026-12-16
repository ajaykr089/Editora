---
"@editora/themes": patch
"@editora/core": patch
---

The editor keeps its spacing and colours inside a shadow root. The theme's custom properties were declared on `:root` only, which matches nothing in a stylesheet linked inside a web component, so every rule built on them lost its value there (the content area had no padding, for one). They are declared on `:host` as well now.
