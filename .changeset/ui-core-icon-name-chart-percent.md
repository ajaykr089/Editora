---
"@editora/ui-core": patch
---

`ui-button` with an `icon` attribute no longer puts the icon's name into the accessible name: `<ui-button icon="cart" href="/orders">All orders</ui-button>` is announced as link "All orders", not "cart All orders". `ui-chart` pie and donut slices no longer put `value-prefix` / `value-suffix` on the share: with `value-prefix="$"` a slice reads "Web: $3,148 (40.8%)", not "($40.8%)".
