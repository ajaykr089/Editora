import { onBeforeUnmount, onMounted, ref } from "vue";
import { isDark, onThemeChange } from "./theme";

/** Whether the page is dark now, kept up to date as the toggle or the system changes it. */
export function useIsDark() {
  const dark = ref(isDark());
  let stop = () => {};
  onMounted(() => (stop = onThemeChange(() => (dark.value = isDark()))));
  onBeforeUnmount(() => stop());
  return dark;
}
