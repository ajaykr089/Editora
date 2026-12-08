<script lang="ts">
  import { setTheme } from "#lib/theme.ts";
  import { darkTheme } from "#lib/theme-state.svelte.ts";

  const dark = darkTheme();
</script>

<!-- ui-button renders a real <button>, so it is focusable and works with Enter and Space. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<ui-button
  variant="ghost"
  size="sm"
  aria-label={dark.current ? "Use the light theme" : "Use the dark theme"}
  onclick={() => setTheme(dark.current ? "light" : "dark")}
>
  <ui-icon name={dark.current ? "sun" : "moon"} decorative></ui-icon>
</ui-button>
