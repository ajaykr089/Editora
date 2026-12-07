---
"@editora/react": minor
---

The editor's typings now list `ariaLabel` and `ariaLabelledBy`. They have worked since 1.1, but TypeScript rejected them. Two new props are for forms: `ariaDescribedBy` points the editing area at a hint or an error message, and `ariaInvalid` marks its content as invalid. A test now fails if the typings and the source list different props.
