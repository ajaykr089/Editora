---
title: "@editora/ui-react"
description: React-first UI package for Editora application and editor interfaces.
keywords: [ui-react, react components, editora]
---

import ComponentIndex from "@site/src/components/ComponentPages";

# @editora/ui-react

React-first UI package for Editora application and editor interfaces.

## Installation

```bash
npm i @editora/ui-react @editora/ui-core
```

If you only need sortable without the broader UI bundles:

```bash
npm i @editora/ui-sortable
```

You can use it either as:

- a standalone web component via `import '@editora/ui-sortable'`
- a standalone React wrapper via `import { Sortable } from '@editora/ui-sortable/react'`

New in 0.7–0.9: typography, spinner, input and button groups, data list, chat and AI components, [21 headless hooks](./headless.md), `asChild` on trigger parts, and [copyable blocks](./blocks.md). See [What's new](../whats-new.md).

## Quick Start

```tsx
import { ThemeProvider, Button, DialogProvider } from "@editora/ui-react";

export function App() {
  return (
    <ThemeProvider>
      <DialogProvider>
        <Button variant="primary">Save</Button>
      </DialogProvider>
    </ThemeProvider>
  );
}
```

## Advanced Showcase

For a full application example instead of isolated component snippets, use the hospital operations app:

- [`Hospital Management Showcase`](/docs/examples/hospital-management-showcase)

It demonstrates `@editora/ui-react` components working together across routing, drawers, dialogs, tables, date pickers, overlays, dashboards, and record-management workflows.

## All components

Each name opens the guide with live examples, or the list of props when there is no guide yet. **API** opens the full list of props.

<ComponentIndex />

## API Reference

| Surface | Type | Notes |
| --- | --- | --- |
| `Button`, `Tooltip`, `Alert`, `Dropdown`, `Input`, `Textarea`, `Field`, `Combobox` | Component exports | Base controls |
| `Badge`, `EmptyState`, `Table`, `DataTable`, `FiltersBar`, `DataViewToolbar`, `Chart`, `Timeline`, `Calendar`, `Carousel`, `Marquee`, `AnimatedText`, `AnimatedBeam`, `Dock`, `Orbiter`, `Stat`, `MetricCard`, `PageHeader`, `PageToolbar`, `RecordHeader`, `CodeBlock`, `CodeSnippet`, `CopyButton` | Component exports | Data display, motion, launcher, metrics, docs, and higher-level workflow/page-shell surfaces |
| `ColorPicker`, `DatePicker`, `DateRangePicker`, `TimePicker`, `DateTimePicker`, `DateRangeTimePicker` | Component exports | Date/time and color controls |
| `Gantt`, `Stepper`, `Wizard`, `QuickActions`, `Sortable` | Component exports | Workflow controls, including standalone-installable sortable drag and drop for both web component and standalone React wrapper use |
| `NavigationMenu`, `Menubar`, `Dialog`, `Popover`, `Tabs`, `Menu`, `ContextMenu` | Component exports | Nav + overlay components |
| `FloatingToolbar`, `BlockControls`, `CommandPalette`, `SelectionPopup`, `PluginPanel` | Component exports | Editor-specific surfaces |
| `Form`, `useForm`, `useFloating` | Component + hooks | Form and floating behavior |
| `Box`, `Flex`, `Grid`, `Section`, `Container`, `Sidebar`, `Breadcrumb`, `AppHeader`, `Drawer`, `Layout`, `Kbd`, `Shortcut` | Component exports | Layout system plus server-safe keycap surfaces |
| `Heading`, `Text`, `Prose`, `Spinner`, `AccessibleIcon`, `Announcer`, `announce` | Component exports | Typography and feedback ([typography](./interactive/typography.md), [spinner](./interactive/spinner.md), [announcer](./interactive/announcer.md)) |
| `ButtonGroup`, `InputGroup`, `NativeSelect`, `Item`, `ItemGroup`, `DataList` | Component exports | Groups, list rows and label/value lists ([input group](./form-inputs/input-group.md), [item](./interactive/item.md), [data list](./interactive/data-list.md)) |
| `Message`, `Bubble`, `BubbleGroup`, `Marker`, `MessageScroller`, `Attachment`, `AttachmentGroup`, `Trace`, `TraceItem`, `Question`, `Questionnaire` | Component exports | Chat and AI interfaces ([chat](./interactive/chat.md), [questionnaire](./interactive/questionnaire.md)) |
| `useHeadlessDialog`, `useHeadlessSelect`, `useHeadlessCombobox`, `useHeadlessMenu`, `useHeadlessToaster` and 16 more | Hooks | Behaviour on your own markup ([headless hooks](./headless.md)) |
| `ThemeProvider`, `useTheme` | Provider + hook | Theme control |
| `DialogProvider`, `useDialog`, `AlertDialogProvider`, `useAlertDialog` | Providers/hooks | Dialog state APIs |
| `Icon` | Component export | Icon wrapper |
| `Toast`, `ToastAPI`, `toast`, `toastApi` | Toast exports | Notification APIs |
| `Checkbox`, `Radio`, `RadioGroup`, `Switch`, `Toggle`, `ToggleGroup`, `AspectRatio`, `Avatar`, `Presence`, `Progress`, `Portal`, `ScrollArea`, `Separator`, `Slot`, `Toolbar`, `VisuallyHidden`, `Collapsible`, `Pagination`, `Accordion`, `AccordionItem`, `AccordionTrigger`, `AccordionPanel`, `DirectionProvider`, `HoverCard`, `Label`, `AlertDialog`, `Select`, `Slider`, `Skeleton` | Component exports | Primitive catalog |

## Best Practices

- Keep provider boundaries explicit and stable.
- Reuse composition patterns across screens for consistency.
- Wrap high-frequency subtrees with memoized adapters where needed.

## Accessibility

Validate aria labels, tab order, and focus return for dialog + menu flows.

## Performance Notes

Prevent broad context churn and avoid recreating large prop objects on every render.

For `Sortable`, normal and moderately large boards are a good fit today. If you plan to render very large visible datasets, validate with your real item count because the surface is not virtualized.
