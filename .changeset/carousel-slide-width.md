---
"@editora/ui-react": patch
---

`Carousel`: each slide is one viewport wide. Slides were as wide as the whole track (N viewports), so their text ran past the visible area and was cut off; padded slides also overflowed on the right.
