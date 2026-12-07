import { createApp } from "vue";
import { installTheme } from "./lib/theme";
import "./elements";
import App from "./App.vue";
import { router } from "./router";
import "./styles.css";

// The theme's colours go in before anything renders, so there is no flash of the wrong theme.
installTheme();

createApp(App).use(router).mount("#app");
