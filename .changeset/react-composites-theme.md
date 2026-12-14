---
"@editora/ui-react": patch
---

Carousel, DataViewToolbar, PageToolbar and RecordHeader use the theme surface and border tokens instead of a fixed white gradient, so they follow a dark theme (their text was light on white), and take the card radius; the carousel dots use the text colour. CodeBlock and the Sidebar search field use the same radius scale.
