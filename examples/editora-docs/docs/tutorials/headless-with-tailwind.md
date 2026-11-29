---
title: "Tutorial: your own components with headless hooks and Tailwind"
description: "Build a plan picker with Editora's headless hooks: a select, a confirmation dialog and a toast, on your own markup and Tailwind classes, with keyboard, focus, screen reader and form support."
sidebar_label: "Headless hooks + Tailwind"
sidebar_position: 2
keywords: [headless, radix, tailwind, select, dialog, toast, accessibility, tutorial]
---

# Your own components with headless hooks and Tailwind

The styled components (`<Select>`, `<Dialog>` …) are the quickest way to a working screen. When you want **your own markup and classes**, for a design system or pixel-perfect brand work, use the headless hooks instead. They render nothing. You put their refs on your elements, and the elements get the roles, keyboard handling, focus management and form behaviour.

This tutorial builds a plan picker:

- a **select** to choose a plan;
- a **dialog** that asks for confirmation;
- a **toast** that confirms the change.

```bash
npm install @editora/ui-react
```

Tailwind is optional here: the hooks set attributes (`data-state`, `data-highlighted`, `aria-*`), and any CSS can style those.

## 1. The select

```tsx
import { useHeadlessSelect } from '@editora/ui-react';

const PLANS = [
  { value: 'free', label: 'Free' },
  { value: 'pro', label: 'Pro' },
  { value: 'team', label: 'Team' },
];

function PlanSelect({ onChange }: { onChange: (plan: string) => void }) {
  const select = useHeadlessSelect({ name: 'plan', placeholder: 'Choose a plan', onValueChange: onChange });
  return (
    <div className="grid gap-1">
      <label htmlFor="plan" className="text-sm font-medium">Plan</label>
      <button
        id="plan"
        ref={select.triggerRef}
        className="flex h-9 items-center justify-between rounded-md border px-3 text-left data-[placeholder]:text-gray-500"
      >
        <span data-select-value />
        <span aria-hidden="true">▾</span>
      </button>
      <div ref={select.listboxRef} hidden className="rounded-md border bg-white p-1 shadow-lg">
        {PLANS.map((plan) => (
          <div
            key={plan.value}
            data-option
            data-value={plan.value}
            className="cursor-default rounded px-2 py-1.5 data-[highlighted]:bg-gray-100 aria-selected:font-semibold"
          >
            {plan.label}
          </div>
        ))}
      </div>
    </div>
  );
}
```

What you get without writing it:

- The button becomes a `role="combobox"`, labelled by its `<label>`.
- Focus stays on the trigger while `aria-activedescendant` follows the active option.
- Arrow keys, Home and End, typeahead, Enter and Escape all work.
- A click outside closes the list, and the list is positioned to stay in view.
- The chosen text goes into `[data-select-value]`.
- With `name`, the value is in the form's `FormData`, and a form reset restores it.

**Two rules** for headless markup:

- **Label it.** A combobox is named by its label, not its text (the text is the chosen value). Give it a `<label for>`, as here, or an `aria-label`.
- **Hidden parts are `hidden`.** The hooks hide closed parts with the `hidden` attribute. A class that sets `display` (Tailwind's `grid` or `flex`) wins over it, so keep display classes off the popup or add `[hidden] { display: none !important }` to your CSS.

## 2. The confirmation dialog

```tsx
import { useHeadlessDialog } from '@editora/ui-react';

function ConfirmDialog({ plan, onConfirm }: { plan: string; onConfirm: () => void }) {
  const dialog = useHeadlessDialog();
  return (
    <>
      <button ref={dialog.triggerRef} disabled={!plan} className="h-9 rounded-md bg-blue-600 px-4 text-white disabled:opacity-50">
        Change plan
      </button>
      <div ref={dialog.contentRef} hidden className="fixed inset-0 m-auto h-fit w-80 rounded-xl bg-white p-6 shadow-xl">
        <h2 className="text-lg font-semibold">Switch to {plan}?</h2>
        <p data-dialog-description className="mt-1 text-sm text-gray-600">You can change it again at any time.</p>
        <div className="mt-4 flex justify-end gap-2">
          <button data-dialog-close className="h-9 rounded-md px-3">Cancel</button>
          <button
            className="h-9 rounded-md bg-blue-600 px-3 text-white"
            onClick={() => {
              onConfirm();
              dialog.setOpen(false);
            }}
          >
            Switch
          </button>
        </div>
      </div>
    </>
  );
}
```

The panel becomes a modal `role="dialog"`, named by its first heading and described by `data-dialog-description`. Focus moves in and is trapped, and the page behind is inert and does not scroll. Escape, a click outside or any `data-dialog-close` button closes it, and focus returns to the trigger.

## 3. The toast

```tsx
import { useHeadlessToaster } from '@editora/ui-react';

function useToasts() {
  const toaster = useHeadlessToaster<{ title: string }>({ duration: 4000 });
  const region = (
    <section ref={toaster.regionRef} className="fixed bottom-4 right-4 w-72">
      <ol className="grid gap-2">
        {toaster.toasts.map((t) => (
          <li
            key={t.id}
            ref={toaster.toastRef(t.id)}
            className="flex items-center justify-between rounded-lg bg-gray-900 p-3 text-white translate-x-[var(--toast-swipe,0)]"
          >
            {t.title}
            <button data-toast-close aria-label="Close" className="h-6 w-6">×</button>
          </li>
        ))}
      </ol>
    </section>
  );
  return { region, show: (title: string) => toaster.toast({ title }) };
}
```

The `<section>` becomes a landmark named "Notifications (F8)", and F8 moves focus to the toasts. Each toast is announced through a live region. Timers pause while the pointer or focus is on a toast. Escape, the close button or a swipe dismisses it.

## 4. Put it together

```tsx
import * as React from 'react';

export function PlanPicker() {
  const [plan, setPlan] = React.useState('');
  const toasts = useToasts();
  return (
    <form className="grid max-w-xs gap-4" onSubmit={(event) => event.preventDefault()}>
      <PlanSelect onChange={setPlan} />
      <ConfirmDialog plan={plan} onConfirm={() => toasts.show(`You are on the ${plan} plan`)} />
      {toasts.region}
    </form>
  );
}
```

Try it with the keyboard only:

1. Tab to the select and press Arrow Down. Arrows move through the plans, and Enter picks one.
2. Tab to "Change plan" and press Enter. Focus moves into the dialog.
3. Tab to "Switch" and press Enter. The toast appears.
4. Press F8 to reach the toast, and Escape to dismiss it.

A screen reader announces each step: the combobox and its value, the dialog's name and description, and the toast's text.

## Next steps

- Every hook, with its options: [Headless hooks](../ui-react/headless.md). There are 21 of them, including combobox, context menu, navigation menu, slider, radio group, toggle group, toolbar and scroll area.
- Without React, the same behaviour comes from `create*` controllers in `@editora/ui-core/headless`.
- Style with the theme tokens: the [Tailwind preset](../theming/tailwind.md) adds `bg-ui-surface`, `text-ui-muted` and the like, so your headless markup follows the same theme (and dark mode) as the styled components.
