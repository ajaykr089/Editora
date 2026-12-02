---
title: Rating
description: Star rating input with half steps, read-only display, sizes, tones and change events.
sidebar_label: Rating
---

# Rating

```tsx live
function RatingDemo() {
  const [value, setValue] = React.useState(4);
  return (
    <ThemeProvider>
      <Rating
        value={value}
        max={5}
        label="Your rating"
        showValue
        onChange={(event) => setValue(event.value)}
      />
    </ThemeProvider>
  );
}
```

## Read-only display

Use `readonly` to show a score people cannot change, for example an average from reviews. `precision={0.5}` allows half stars.

```tsx live
function AverageRating() {
  return (
    <ThemeProvider>
      <Rating value={3.5} max={5} precision={0.5} readonly ariaLabel="Average rating, 3.5 out of 5" />
    </ThemeProvider>
  );
}
```

## Props

`value`, `max`, `precision` (`1` or `0.5`), `disabled`, `readonly`, `label`, `showValue`, `size` (`sm`, `md`, `lg`), `variant` (`default`, `soft`, `glass`, `contrast`, `minimal`), `tone` (`neutral`, `info`, `success`, `warning`, `danger`), `shape`, `radius`, `animation`, `ariaLabel`, `ariaLabelledBy`, `ariaDescribedBy`, `onChange`

## Notes

- `onChange` receives `{ value, max, precision, disabled, readonly }`.
- Give every rating a name: a visible `label`, or `ariaLabel` when the meaning is clear from the page around it.
- The arrow keys change the value; Home and End go to the lowest and highest value.
- The web component is `<ui-rating>` from `@editora/ui-core`.
