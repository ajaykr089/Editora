---
title: "@editora/ui-core"
description: UI primitives and foundational components for Editora integrations.
keywords: [ui-core, components, primitives]
---

# @editora/ui-core

UI primitives and foundational components for Editora integrations.

## Installation

```bash
npm i @editora/ui-core
```

```ts
import "@editora/ui-core";
```

New in 0.7–0.9: 26 new elements (typography, spinner, input and button groups, data list, carousel, chat and AI elements), headless controllers in `@editora/ui-core/headless`, a Custom Elements Manifest and typings for [Vue and Svelte](./frameworks.md). See [What's new](../whats-new.md).

## Quick Start

```ts
import { createDialogManager, showToast } from "@editora/ui-core";

const dialogs = createDialogManager();
await dialogs.alert({ title: "Saved", description: "Document changes were persisted." });
showToast({ message: "Saved", level: "success" });
```

## API Reference

| Surface | Type | Notes |
| --- | --- | --- |
| `showToast` | Function export | Notification utility |
| `createDialogManager`, `createAlertDialogManager` | Function exports | Promise-based dialog utilities |
| `export * from './signal'` | Module re-export | Reactive state primitives |
| `export * from './ElementBase'` | Module re-export | Base custom-element utilities |
| `export * from './theme'`, `./portal`, `./focusManager`, `./overlayManager`, `./plugin`, `./icons` | Module re-exports | Shared runtime utilities |
| `UIButton`, `UITooltip`, `UIDropdown`, `UIInput`, `UIForm`, `UIPopover`, `UITabs`, `UIMenu`, `UIIcon`, `UIToast`, `UILabel` | Class exports | Core controls |
| `createDialog`, `createPopover`, `createMenu`, `createContextMenu`, `createTabs`, `createListbox`, `createSelect`, `createCombobox`, `createAccordion`, `createCollapsible`, `createTooltip`, `createHoverCard`, `createToggleGroup`, `createToolbar`, `createCheckbox`, `createSwitch`, `createRadioGroup`, `createSlider`, `createNavigationMenu`, `createScrollArea`, `createToaster` | Function exports (also `@editora/ui-core/headless`) | WAI-ARIA behaviour on your own markup ([headless guide](../ui-react/headless.md)) |
| `createThemeTokens`, `themeToCss`, `applyTheme`, `applySystemTheme` | Function exports | Themes and dark mode ([theme builder](../theming/theme-builder.mdx)) |
| `custom-elements.json`, `@editora/ui-core/vue`, `@editora/ui-core/svelte`, `html-custom-data.json` | Package files | Tooling and framework typings ([frameworks](./frameworks.md)) |
| `UIPagination`, `UIHoverCard`, `UICollapsible`, `UIDirectionProvider`, `UIAccordion`, `UICheckbox`, `UIRadioGroup`, `UISwitch`, `UISlider`, `UISelect`, `UIToggle`, `UIToggleGroup` | Class exports | Interaction controls |
| `UIAlertDialog`, `UIAspectRatio`, `UIAvatar`, `UIBadge`, `UITable`, `UINavigationMenu`, `UIMenubar`, `UIContextMenu` | Class exports | Navigation/data primitives |
| `UIPresence`, `UIProgress`, `UIMarquee`, `UIAnimatedText`, `UIAnimatedBeam`, `UIDock`, `UIOrbiter`, `UIScrollArea`, `UISeparator`, `UISlot`, `UIToolbar`, `UIPortal`, `UIVisuallyHidden` | Class exports | Utility primitives |
| `UIBox`, `UIFlex`, `UIGrid`, `UISection`, `UIContainer`, `UIBreadcrumb`, `UISidebar`, `UIAppHeader`, `UIDrawer`, `UIDialog`, `UILayout` | Class exports | Layout system ([guide](../ui-react/layout-system.md)) |
| `UIRow`, `UICol` | Class exports (0.11.0) | 12-column rows and columns with responsive spans ([guide](../ui-react/interactive/row.md)) |
| `UIBlockControls`, `UIPluginPanel`, `UIFloatingToolbar`, `UISelectionPopup`, `UICommandPalette` | Class exports | Editor-oriented controls |
| `UITextarea`, `UIField`, `UICombobox`, `UIAlert`, `UISkeleton`, `UIEmptyState`, `UIDataTable`, `UIChart`, `UITimeline`, `UICalendar`, `UIOdometer` | Class exports | Form/data components |
| `UIColorPicker`, `UIDatePicker`, `UIDateRangePicker`, `UITimePicker`, `UIDateTimePicker`, `UIDateRangeTimePicker`, `UIGantt`, `UIStepper`, `UIWizard`, `UIQuickActions` | Class exports | Advanced input/workflow components |
| `UISpinner`, `UIKbd`, `UIHeading`, `UIText`, `UIProse`, `UIAccessibleIcon`, `UIAnnouncer`, `UIButtonGroup`, `UIInputGroup`, `UINativeSelect`, `UIItem`, `UIItemGroup`, `UICodeBlock`, `UICarousel` | Class exports (0.7.0) | Typography, groups, list rows, code and carousel |
| `UIMessage`, `UIBubble`, `UIBubbleGroup`, `UIMarker`, `UIMessageScroller`, `UIAttachment`, `UIAttachmentGroup`, `UITrace`, `UITraceItem`, `UIQuestion`, `UIQuestionnaire` | Class exports (0.7.0) | Chat and agent UI |
| `announce`, `clearAnnouncements` | Function exports (0.7.0) | Screen-reader announcements through shared live regions |
| Dialog type contracts (`UIAlertDialog*`, `UIDialog*`) | Type exports | Typed dialog payload/event details |

## Best Practices

- Register once during app startup.
- Keep dialog manager instances shared at app shell level.
- Use theme tokens for all brand customizations.

## Accessibility

Check keyboard focus, escape handling, and role semantics for all overlay components.

## Performance Notes

Avoid repetitive global registrations and keep portal-driven overlays lightweight.

## Component Docs

- [Marquee](/docs/ui-core/marquee) - Infinite scrolling rail for text, cards, media, and vertical feeds
- [AnimatedText](/docs/ui-core/animated-text) - Text-first animation primitive for hero copy, status callouts, and narrative UI
- [AnimatedBeam](/docs/ui-core/animated-beam) - Animated integration-diagram beams between nodes and hubs
- [Dock](/docs/ui-core/dock) - MacOS-style launcher and command shelf with magnification and roving focus
- [Orbiter](/docs/ui-core/orbiter) - Multi-ring orbital motion around a central focal point
