<h1 align="center">@editora/ui-react</h1>

<p align="center">
  React components for building application UIs: forms, data tables, dialogs, pickers, charts and a Gantt planner. Typed
  props, typed event details, and hooks for forms, dialogs, themes and floating layers. Built on
  <a href="https://www.npmjs.com/package/@editora/ui-core"><code>@editora/ui-core</code></a>.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@editora/ui-react"><img src="https://img.shields.io/npm/v/@editora/ui-react.svg" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/@editora/ui-react"><img src="https://img.shields.io/npm/dm/@editora/ui-react.svg" alt="npm downloads"></a>
  <a href="https://github.com/ajaykr089/Editora/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/@editora/ui-react.svg" alt="license"></a>
  <a href="https://www.npmjs.com/package/@editora/ui-react"><img src="https://img.shields.io/npm/types/@editora/ui-react.svg" alt="TypeScript types included"></a>
</p>

<p align="center">
  <a href="https://docs.editorakit.dev/">Component catalog</a> ·
  <a href="https://storybook.editorakit.dev/">Storybook</a> ·
  <a href="https://codesandbox.io/p/github/ajaykr089/editora-codesandbox/main">CodeSandbox</a> ·
  <a href="https://github.com/ajaykr089/Editora/blob/main/packages/ui-react/CHANGELOG.md">Changelog</a> ·
  <a href="https://github.com/ajaykr089/Editora">GitHub</a>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/ui-react/docs/images/components.png" alt="A set of React components: a labelled text field, buttons, badges and avatars, a warning alert, a switch, a checkbox, a progress bar and a date picker" width="900">
</p>

## Features

- **A broad catalog**: inputs and forms, pickers, tables, tabs, menus, dialogs, drawers, charts, chat and AI
  components, a calendar and a Gantt planner. [The full list](#components).
- **Headless hooks** for your own markup and styles, **`asChild`**, and **copyable blocks**, as in shadcn/ui and Radix.
- **Typed props and events.** Callbacks receive a typed `detail`, not a raw DOM event.
- **Forms that validate**: `<Form>` collects the values of the controls inside it, and `useForm()` drives it.
- **Promise dialogs**: `await dialog.confirm({...})`, with providers that work in React `StrictMode`.
- **Theming** with design tokens, persisted if you want.
- **Floating layers**: hooks for popovers, menus and tooltips with flip, shift and focus management.
- Wrappers for [`@editora/ui-core`](https://www.npmjs.com/package/@editora/ui-core), so the components are standard
  custom elements underneath.

## What's new

**0.9.0** (2026-11-28): see [What's new](https://docs.editorakit.dev/docs/whats-new) for everything, with links.

- **21 headless hooks**, the behaviour of a component on your own markup and styles (Tailwind or any CSS): `useHeadlessDialog`, `…Popover`, `…Menu`, `…ContextMenu`, `…Tabs`, `…Listbox`, `…Select`, `…Combobox`, `…Accordion`, `…Collapsible`, `…Tooltip`, `…HoverCard`, `…ToggleGroup`, `…Toolbar`, `…Checkbox`, `…Switch`, `…RadioGroup`, `…Slider`, `…NavigationMenu`, `…ScrollArea`, `…Toaster`. [Below](#headless-hooks), and a [tutorial](https://docs.editorakit.dev/docs/tutorials/headless-with-tailwind).
- **`asChild`** on `Popover.Trigger`, `HoverCard.Trigger`, `Dropdown.Trigger`, `Menu.Trigger`, `Accordion.Trigger`, `NavigationMenu.Trigger` and `NavigationMenu.Link`: render your own element, a router `<Link>` for example, with the part's behaviour.
- **13 copyable blocks** (sign in, sign up, pricing, orders, checkout, team, FAQ, dashboard, app shell, chat, settings, empty state, 404): `npx @editora/cli add block-pricing`. [Blocks](https://docs.editorakit.dev/docs/ui-react/blocks).
- Dark mode is now tested on every story; this fixed contrast in Dock, Animated list, Multi select, Toggle group and Number ticker. Touch works for the slider, the context menu's long press and toast swipes.

**0.7.0 and 0.8.0** (2026-11-28)

- New components: `Heading`, `Text`, `Prose`, `Spinner`, `AccessibleIcon`, `Announcer` (and `announce()`), `ButtonGroup`, `InputGroup`, `NativeSelect`, `Item`, `ItemGroup`, `DataList`, and for chat and AI interfaces `Message`, `Bubble`, `BubbleGroup`, `Marker`, `MessageScroller`, `Attachment`, `AttachmentGroup`, `Trace`, `TraceItem`, `Question`, `Questionnaire`.
- `Chart` draws `pie` and `radar` charts; `Button` has `outline`, `soft`, `surface` and `link` looks.
- A [Tailwind preset](https://docs.editorakit.dev/docs/theming/tailwind) whose utilities read the theme (`bg-ui-surface`, `text-ui-muted`, …), and a [theme builder](https://docs.editorakit.dev/docs/theming/theme-builder).

**0.6.0**

- A bundler keeps only the components you import, from the package root too: `import { Button } from
  '@editora/ui-react'` went from about 590 KB to 10.5 KB gzipped (Vite, React left out), the same as
  `@editora/ui-react/Button`.
- **Breaking:** importing from this package no longer registers every `@editora/ui-core` element. If you write raw
  `<ui-…>` tags yourself, import their entries (`@editora/ui-core/progress`) or `@editora/ui-core` once. A console
  warning names any unregistered tag on the page.

**0.3.0** (2026-11-07)

- `Form` takes `errors` to show errors from a server response on their fields, and focuses the first one.
- `DataTable` for server-driven screens: `serverSide` with `totalRows`, `hiddenColumns`, and rows with `data-href`
  that open as links.
- `FiltersBar` date range with presets (`dateRange`, `dateRangePresets`, `commonDateRangePresets`).
- Charts include their data as a table for screen readers; `showTable` shows it on screen.
- Fixes: a pager placed after its `DataTable` now pages it, a file's Retry button retries only that file, focus stays
  on the first field with an error, and `Switch` toggles on `element.click()` and assistive-technology activation.

**0.2.0** (2026-11-07)

- **Behaviour change:** `Input` and `Textarea` `onChange` fires on every keystroke, like React's `<input>`. The old
  "on blur or Enter" event is the new `onCommit` prop. `defaultValue` is new on Input, Textarea, NumberField and
  Combobox.
- **Behaviour change:** form fields are form-associated, so an empty `required` field now blocks a native form submit
  (add `novalidate` to validate in JavaScript), and Enter in a text field submits its form.
- Controlled props (`value`, `checked`, `open`, `selected`, `page`, ...) win when you pass a change handler.
- `<NavigationProvider navigate={(href) => router.push(href)}>` routes Sidebar, Breadcrumb, Tabs and Pagination links
  through your router.
- `Layout variant="shell"` app frame with an off-canvas sidebar on narrow screens; `ThemeProvider density`;
  `Card.Actions`, `EmptyState variant="plain"`, `Alert live={false}`, `descriptionPosition="below"`.
- `<EditoraPreloadStyle />` stops server-rendered pages from jumping while the components load.
- Built-in icons load on first use, so a Button costs 8.9 KB gzipped instead of 55.9 KB.
- Fixes: events bubbling from a child no longer trigger a parent's `onChange`/`onClose` (a checkbox in a tab panel
  closed the panel), the first render has every prop applied, Select shows its placeholder for `value=""`, focus traps
  in Dialog and Drawer reach the fields inside them, and missing numeric attributes keep their defaults (toasts showed
  1 at a time, tooltips opened with no delay).

Every change, with details: [CHANGELOG.md](https://github.com/ajaykr089/Editora/blob/main/packages/ui-react/CHANGELOG.md)
and [GitHub Releases](https://github.com/ajaykr089/Editora/releases).

## Install

```bash
npm install @editora/ui-react
```

`@editora/ui-core` comes with the package. It is tested with React 18 and 19 (the peer range is React 16.8 to 20). These components render custom elements, which are
defined in the browser only: see [Server rendering](#server-rendering).

## Quick start

```tsx
import { Button, Input, ThemeProvider } from '@editora/ui-react';

export default function App() {
  return (
    <ThemeProvider>
      <div style={{ display: 'grid', gap: 12, maxWidth: 360 }}>
        <Input name="title" label="Title" placeholder="Untitled" clearable />
        <Button variant="primary">Save</Button>
      </div>
    </ThemeProvider>
  );
}
```

The picture at the top of this page is made of these components:

```tsx
import { Alert, Avatar, Badge, Button, Checkbox, DatePicker, Input, Progress, Switch } from '@editora/ui-react';

export default function Gallery() {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, alignItems: 'start' }}>
      <div style={{ display: 'grid', gap: 16 }}>
        <Input label="Project name" description="Shown in the sidebar" placeholder="Untitled" clearable />

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button variant="primary">Save</Button>
          <Button variant="secondary">Cancel</Button>
          <Button variant="ghost">Skip</Button>
          <Button variant="danger">Delete</Button>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Badge tone="success" text="Live" />
          <Badge tone="warning" text="Review" />
          <Badge tone="danger" text="Failed" />
          <Avatar initials="AM" />
          <Avatar initials="JK" />
        </div>

        <Alert title="Heads up" description="Your trial ends in 3 days." tone="warning" />
      </div>

      <div style={{ display: 'grid', gap: 16 }}>
        <Switch checked label="Email notifications" description="A summary every Monday" />
        <Checkbox checked>Remember me</Checkbox>
        <Progress value={64} />
        <DatePicker label="Start date" clearable />
      </div>
    </div>
  );
}
```

## Import from the package or from one component

Import from the package root or from a component's own entry: a bundler keeps only the components you use either way.
Each component registers the custom elements it renders, and the package declares no side effects, so the ones you do not
import are dropped.

```tsx
// From the package root.
import { Button, Input } from '@editora/ui-react';
// Or from one component's own entry, which costs the same.
import ButtonOnly from '@editora/ui-react/Button';
import InputOnly from '@editora/ui-react/Input';

export default function Imports() {
  return (
    <div style={{ display: 'grid', gap: 12, maxWidth: 360 }}>
      <Input label="From the root" />
      <InputOnly label="From its own entry" />
      <Button>Root</Button>
      <ButtonOnly>Own entry</ButtonOnly>
    </div>
  );
}
```

Measured with a Vite production build, React left out: what the page loads up front, and what loads later only if it
is needed (the icon catalog, the first time an icon is drawn).

| Import | Up front, gzipped | Later, if needed |
| --- | --- | --- |
| `import { Button } from '@editora/ui-react'` | 10.5 KB | 50 KB |
| `import Button from '@editora/ui-react/Button'` | 10.5 KB | 50 KB |
| `import { Input } from '@editora/ui-react'` | 10.8 KB | none |
| `import { DataTable } from '@editora/ui-react'` | 17.8 KB | none |
| `Button`, `Input`, `Checkbox`, `Dialog` and `DataTable` from the root | 47.7 KB | 50 KB |

Every page also fetches a 0.4 KB check three seconds after the first render (see the note below).

**Writing `<ui-…>` tags yourself?** A component registers only the elements it renders, so a raw tag in your own JSX or
HTML (`<ui-progress value="40">`) needs its element registered: import `@editora/ui-core/progress`, or
`@editora/ui-core` once to register every element. Until then the tag renders as an empty unknown element, and the page
logs a warning that names it: that check is the 0.4 KB fetched three seconds after the first render. Before 0.6.0 any import from this package registered every element, about 600 KB gzipped.

## Forms

`<Form>` finds the `name`d controls inside it. `useForm()` gives you its methods; `onDirtyChange` tells you when the
values differ from the starting ones:

```tsx
import { useState } from 'react';
import { Form, Field, Input, Button, useForm } from '@editora/ui-react';

export default function ProfileForm() {
  const { ref, submit, validate, getValues, reset } = useForm();
  const [dirty, setDirty] = useState(false);

  return (
    <Form
      ref={ref}
      autosave
      guardUnsaved
      onSubmit={(values) => console.log('submit', values)}
      onInvalid={(errors) => console.log('invalid', errors)}
      onDirtyChange={(isDirty) => setDirty(isDirty)}
      style={{ display: 'grid', gap: 12, maxWidth: 520 }}
    >
      <Field label="Full name" required>
        <Input name="fullName" required />
      </Field>

      <Field label="Email" required>
        <Input name="email" type="email" required />
      </Field>

      <div style={{ display: 'flex', gap: 8 }}>
        <Button variant="secondary" onClick={() => validate()}>Validate</Button>
        <Button variant="secondary" onClick={() => console.log(getValues())}>Values</Button>
        <Button variant="secondary" onClick={() => reset()}>Reset</Button>
        <Button onClick={() => submit()} disabled={!dirty}>Submit</Button>
      </div>
    </Form>
  );
}
```

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/ui-react/docs/images/form.png" alt="The form after pressing Validate with both required fields empty: each field shows the message Please fill out this field." width="900">
</p>

`useForm()` returns `ref`, `submit()`, `validate()`, `getValues()`, `reset(values?)`, `isDirty()` and `markClean()`.
`autosave` reports the values through `onAutosave` after they stop changing, and `guardUnsaved` warns before the page is
left with unsaved changes.

## Promise dialogs

Wrap your app in the providers, then `await` the answer from anywhere inside:

```tsx
import { DialogProvider, useDialog, AlertDialogProvider, useAlertDialog, Button } from '@editora/ui-react';

function Actions() {
  const dialog = useDialog();
  const alerts = useAlertDialog();

  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <Button
        onClick={async () => {
          const res = await dialog.confirm({
            title: 'Archive project?',
            description: 'You can restore it later.',
            submitText: 'Archive'
          });
          console.log(res);
        }}
      >
        Confirm
      </Button>

      <Button
        variant="secondary"
        onClick={async () => {
          const res = await alerts.prompt({
            title: 'Rename',
            input: { required: true, placeholder: 'New name' }
          });
          console.log(res);
        }}
      >
        Prompt
      </Button>
    </div>
  );
}

export default function DialogExample() {
  return (
    <DialogProvider>
      <AlertDialogProvider>
        <Actions />
      </AlertDialogProvider>
    </DialogProvider>
  );
}
```

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/ui-react/docs/images/dialog.png" alt="A confirm dialog titled Archive project? with the text You can restore it later, and Cancel and Archive buttons, over a dimmed page" width="700">
</p>

`useDialog()` has `open()` and `confirm()`. `useAlertDialog()` is for confirmations and prompts that need an answer.
Both resolve with an object whose `action` says what the user did. The providers work in `StrictMode`.

## Data tables

`DataTable` gives a table sorting, selection, column resizing and paging. Link a `Pagination` to it with
`paginationId`:

```tsx
import { DataTable, Pagination } from '@editora/ui-react';
import { useState } from 'react';

export default function UsersTable() {
  const [page, setPage] = useState(1);

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <DataTable
        sortable
        selectable
        resizableColumns
        draggableColumns
        page={page}
        pageSize={2}
        paginationId="users-pager"
        onPageChange={(d) => setPage(d.page)}
        onSortChange={(d) => console.log('sort', d)}
        onRowSelect={(d) => console.log('rows', d.indices)}
      >
        <table>
          <thead>
            <tr>
              <th data-key="id">ID</th>
              <th data-key="name">Name</th>
              <th data-key="role">Role</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>1</td><td>Asha</td><td>Admin</td></tr>
            <tr><td>2</td><td>Marco</td><td>Editor</td></tr>
            <tr><td>3</td><td>Lena</td><td>Viewer</td></tr>
            <tr><td>4</td><td>Tariq</td><td>Editor</td></tr>
          </tbody>
        </table>
      </DataTable>

      <Pagination id="users-pager" page={page} />
    </div>
  );
}
```

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/ui-react/docs/images/data-table.png" alt="A table with sortable ID, Name and Role columns showing two rows, and a pager with two pages that reads Showing 1-2 of 4" width="900">
</p>

## Pickers

```tsx
import { DatePicker, DateRangePicker, DateTimePicker, ColorPicker } from '@editora/ui-react';

export default function PickersDemo() {
  return (
    <div style={{ display: 'grid', gap: 12, maxWidth: 420 }}>
      <DatePicker label="Start date" clearable onValueChange={(v) => console.log(v)} />
      <DateRangePicker label="Window" closeOnSelect />
      <DateTimePicker label="Publish at" />
      <ColorPicker mode="popover" format="hex" alpha presets={['#2563eb', '#16a34a', '#dc2626']} />
    </div>
  );
}
```

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/ui-react/docs/images/pickers.png" alt="A date picker, a date range picker, a date and time picker and a colour picker" width="900">
</p>

## Theming

`ThemeProvider` applies the design tokens of `@editora/ui-core` as CSS variables. With `storageKey` it remembers the
theme in `localStorage`:

```tsx
import { Button, ThemeProvider } from '@editora/ui-react';

export default function Themed() {
  return (
    <ThemeProvider
      tokens={{
        colors: { primary: '#0f766e', text: '#0f172a', background: '#ffffff' },
        radius: '10px'
      }}
      storageKey="my-app.theme"
    >
      <Button variant="primary">Save</Button>
    </ThemeProvider>
  );
}
```

## Gantt planner

`Gantt` is a planning timeline: tasks, summary rows and milestones, dependencies, baselines, critical tasks, drag and
resize, keyboard selection and a toolbar for zoom, filter and sort.

```tsx
import { Gantt, type GanttLink, type GanttTask } from '@editora/ui-react';
import { useState } from 'react';

const initialTasks: GanttTask[] = [
  {
    id: 'foundation',
    label: 'Foundation',
    start: '2026-02-01',
    end: '2026-02-18',
    progress: 68,
    baselineStart: '2026-01-29',
    baselineEnd: '2026-02-14',
    critical: true
  },
  {
    id: 'handoff',
    label: 'Handoff milestone',
    start: '2026-02-20',
    type: 'milestone',
    tone: 'success'
  }
];

const links: GanttLink[] = [
  { id: 'foundation-handoff', source: 'foundation', target: 'handoff', type: 'e2s' }
];

export default function PlanningDemo() {
  const [tasks, setTasks] = useState(initialTasks);

  return (
    <Gantt
      tasks={tasks}
      links={links}
      zoom="week"
      sort="start"
      barVariant="soft"
      onTaskChange={({ id, start, end }) => {
        setTasks((items) => items.map((task) => task.id === id ? { ...task, start: start ?? task.start, end: end ?? task.end } : task));
      }}
      onTaskDelete={({ id }) => setTasks((items) => items.filter((task) => task.id !== id))}
      onLinkSelect={(detail) => console.log('dependency selected', detail)}
    />
  );
}
```

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/ui-react/docs/images/gantt.png" alt="A Gantt chart with a task bar for Foundation, a baseline under it, and an arrow to the Handoff milestone" width="900">
</p>

- Dependency types: `e2s`, `s2s`, `e2e` and `s2e`. Bar designs: `solid`, `soft`, `striped`, `outline` and `glass`.
- Also in the data: baselines, critical tasks, milestones, parent and child summaries, assignees, progress and split
  segments. Row virtualization turns on for large task sets; pass `virtualized={false}` for small custom layouts.
- Planner features are props: `zoom` (including `fit`), `weekStart`, `locale`, `labels`, `columns`, `gridWidth`, `fill`, `maxHeight`, `snap`,
  `nonWorkingDays`, `holidays`, `autoSummary`, `cascade`, `schedule="auto"`, `criticalPath`, `linkable`, `creatable` and `initialScroll`.
  The chart reports what the user does (`onBeforeTaskChange`, which can refuse a change with `preventDefault()`, `onTaskChange`,
  `onTaskRename`, `onTaskCreate`, `onLinkCreate`, `onLinkDelete`, `onTaskToggle`, `onGridResize`) and your state stays the source of truth.
- A ref gives the element's methods: `scrollToDate`, `scrollToTask`, `toggleTask`, `expandAll`, `collapseAll` and `exportSvg`
  (the whole chart as an SVG string). The chart also prints as a whole.
- The attribute-by-attribute guide, with a full planner example and screenshot, is in the
  [`@editora/ui-core` README](https://github.com/ajaykr089/Editora/tree/main/packages/ui-core#gantt-chart); the props above are the same options.
- The types `GanttTask`, `GanttLink`, `GanttTaskChangeDetail`, `GanttLinkSelectDetail`, `GanttLabels`, `GanttColumn`,
  `GanttBeforeTaskChangeDetail`, `GanttTaskRenameDetail`, `GanttTaskCreateDetail`, `GanttLinkCreateDetail` and `GanttElement` are exported.

## Floating layers

`useFloating()` positions a layer next to its anchor; `useInteractions()` combines the interaction hooks. This is the
layer the menus, popovers and tooltips are built on:

```tsx
import {
  FloatingArrow,
  FloatingFocusManager,
  FloatingPortal,
  useClick,
  useDismiss,
  useFloating,
  useInteractions
} from '@editora/ui-react';

export default function Example() {
  const floating = useFloating({
    placement: 'bottom-start',
    offset: 10,
    flip: true,
    shift: true,
    fitViewport: true,
    strategy: 'fixed'
  });

  const interactions = useInteractions([
    useClick(floating.context),
    useDismiss(floating.context)
  ]);

  return (
    <>
      <button ref={floating.referenceRef} {...interactions.getReferenceProps()}>
        Open
      </button>

      {floating.open ? (
        <FloatingPortal>
          <FloatingFocusManager context={floating.context}>
            <div
              ref={floating.floatingRef}
              {...interactions.getFloatingProps({
                style: {
                  position: 'fixed',
                  top: floating.coords.top,
                  left: floating.coords.left
                }
              })}
            >
              <FloatingArrow context={floating.context} fill="#fff" stroke="#111827" />
              Floating content
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      ) : null}
    </>
  );
}
```

More hooks: `useHover`, `useFocus`, `useRole`, `useListNavigation` and `useTypeahead`. More helpers: `FloatingOverlay`,
`FloatingTree`, `FloatingList` and `FloatingDelayGroup`. For the same engine without React, see `createPositioner` in
[`@editora/ui-core`](https://www.npmjs.com/package/@editora/ui-core#floating-positioning).

## Components

**Forms and inputs:**
`Form`, `Field`, `Label`, `Input`, `Textarea`, `Select`, `Combobox`,
`Checkbox`, `Radio`, `RadioGroup`, `Switch`, `Slider`,
`DatePicker`, `DateRangePicker`, `TimePicker`, `DateTimePicker`, `DateRangeTimePicker`, `ColorPicker`

**Data and display:**
`Table`, `DataTable`, `Pagination`, `Calendar`, `Chart`, `Timeline`, `Gantt`,
`Badge`, `Alert`, `Skeleton`, `EmptyState`, `Progress`, `Avatar`, `AspectRatio`

**Overlays and interaction:**
`Tooltip`, `HoverCard`, `Popover`, `Dropdown`, `Menu`, `Menubar`, `ContextMenu`,
`Dialog`, `AlertDialog`, `Drawer`, `Portal`, `Presence`,
`CommandPalette`, `QuickActions`, `Toolbar`, `FloatingToolbar`, `BlockControls`, `SelectionPopup`, `PluginPanel`

**Navigation and layout:**
`Layout`, `Sidebar`, `AppHeader`, `Breadcrumb`, `NavigationMenu`, `Tabs`,
`Box`, `Flex`, `Grid`, `Row`, `Col`, `Section`, `Container`, `Separator`, `Slot`, `VisuallyHidden`,
`Accordion`, `Collapsible`, `Stepper`, `Wizard`, `DirectionProvider`

**Text and feedback:**
`Heading`, `Text`, `Prose`, `Kbd`, `CodeBlock`, `Spinner`, `AccessibleIcon`, `Announcer`

**Lists, groups and media:**
`Item`, `ItemGroup`, `DataList`, `ButtonGroup`, `InputGroup`, `NativeSelect`, `Carousel`

**Chat and AI:**
`Message`, `Bubble`, `BubbleGroup`, `Marker`, `MessageScroller`, `Attachment`, `AttachmentGroup`, `Trace`, `TraceItem`, `Question`, `Questionnaire`

**Providers and hooks:**
`DialogProvider`, `useDialog`, `AlertDialogProvider`, `useAlertDialog`, `ThemeProvider`, `useTheme`, `useForm`, `useFloating`

**Headless hooks** (your markup, Editora's behaviour): `useHeadlessDialog`, `useHeadlessPopover`, `useHeadlessMenu`, `useHeadlessContextMenu`, `useHeadlessTabs`, `useHeadlessListbox`, `useHeadlessSelect`, `useHeadlessCombobox`, `useHeadlessAccordion`, `useHeadlessCollapsible`, `useHeadlessTooltip`, `useHeadlessHoverCard`, `useHeadlessToggleGroup`, `useHeadlessToolbar`, `useHeadlessCheckbox`, `useHeadlessSwitch`, `useHeadlessRadioGroup`, `useHeadlessSlider`, `useHeadlessNavigationMenu`, `useHeadlessScrollArea`, `useHeadlessToaster`

## Headless hooks

When you want your own markup and classes, the headless hooks give you the behaviour only. They handle roles, keyboard, focus, dismissal, positioning and form values, and they render nothing:

```tsx
import { useHeadlessSelect } from '@editora/ui-react';

export default function PlanSelect() {
  const select = useHeadlessSelect({ name: 'plan', placeholder: 'Choose a plan' });
  return (
    <>
      <label htmlFor="plan">Plan</label>
      <button id="plan" ref={select.triggerRef} className="rounded-md border px-3"><span data-select-value /></button>
      <div ref={select.listboxRef} hidden className="rounded-md border bg-white p-1 shadow">
        <div data-option data-value="free" className="data-[highlighted]:bg-gray-100">Free</div>
        <div data-option data-value="pro" className="data-[highlighted]:bg-gray-100">Pro</div>
      </div>
    </>
  );
}
```

Guide: [Headless hooks](https://docs.editorakit.dev/docs/ui-react/headless). Without React, the same controllers are in `@editora/ui-core/headless` (`createSelect`, `createDialog`, …).

## Copy the source

Prefer to own the code, the way shadcn/ui works? `npx @editora/cli add button --copy` copies a component and exactly the files it imports into your project. `npx @editora/cli add block-pricing` copies a whole page section. `npx @editora/cli diff` shows what changed, yours and upstream. See [the blocks tutorial](https://docs.editorakit.dev/docs/tutorials/build-pages-from-blocks).

## Server rendering

The package can be imported on the server: loading a module does not touch the DOM, and the custom elements are defined
only in the browser. A `'use client'` file that uses these components is still rendered on the server first (Next.js
does this), and that HTML carries the `<ui-*>` tags, which upgrade once the browser has loaded the package.

In React Server Components import from `@editora/ui-react/server`. It has no hooks, so a server component can load it,
and it holds the components that need none: `Box`, `Flex`, `Grid`, `Row`, `Col`, `Container`, `Section`, `Separator`, `Anchor`,
`AspectRatio`, `Field`, `Label`, `Icon`, `Kbd`, `Shortcut`, `Stat`, `MetricCard`, `CodeBlock`, `CodeSnippet`,
`DirectionProvider` and `VisuallyHidden`. It only renders the markup. To define the elements, import
`@editora/ui-react/client` (or the package root) from a client component; a page made of server components alone never
loads the definitions, so its `<ui-*>` tags are not upgraded.

In development React can log a hydration warning for client components: the elements add their own inline styles and
attributes as soon as they are defined, before React hydrates. The page works. The dialog providers create their host
element on the client, in an effect, and clean it up when they unmount.

## Troubleshooting

- **A component renders as an empty tag, or React warns that a tag is not registered.** Import the wrapper from the
  package root or from its own entry (`@editora/ui-react/Button`); both register the element.
- **A `<ui-…>` tag you wrote yourself stays empty, and the console says it is not registered.** Since 0.6.0 importing
  from this package registers only the elements its components render. Import that element's entry
  (`@editora/ui-core/progress`), or `@editora/ui-core` once for all of them.
- **A callback does not fire as expected.** Use the typed `detail` that wrapper callbacks receive, such as
  `onPageChange={(d) => d.page}`, instead of parsing the DOM event.

## The rest of the family

| Package | |
| --- | --- |
| [`@editora/ui-core`](https://www.npmjs.com/package/@editora/ui-core) | The web components these wrap, for any framework. |
| [`@editora/ui-sortable`](https://www.npmjs.com/package/@editora/ui-sortable) | Sortable lists and boards, with a React wrapper. |
| [`@editora/toast`](https://www.npmjs.com/package/@editora/toast) | Toast notifications. |
| [`@editora/react`](https://www.npmjs.com/package/@editora/react) | The Editora rich text editor for React. |
| [`@editora/react-native-ui`](https://www.npmjs.com/package/@editora/react-native-ui) | A small UI kit for React Native and Expo. |

## License

MIT © [Ajay Kumar](https://github.com/ajaykr089)
