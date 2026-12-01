// The components with a live example in previews.tsx, kept apart so the page can list them without
// loading the examples' code. previews.tsx is typed against this list, so a name without an example fails the type check.
export const previews = [
  "Button",
  "Badge",
  "Switch",
  "Checkbox",
  "Slider",
  "Avatar",
  "Progress",
  "Rating",
  "Tabs",
  "Pagination",
  "Spinner",
  "Alert",
  "ToggleGroup",
  "Toggle",
  "TagsInput",
  "Calendar",
  "Kbd",
  "Tooltip",
  "Skeleton",
] as const;
