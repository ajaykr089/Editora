import { bootstrapApplication } from "@angular/platform-browser";
import { appConfig } from "./app/app.config";
import { App } from "./app/app";
import { installTheme } from "./app/lib/theme";
import "./app/elements";

// The theme's colours go in before anything renders, so there is no flash of the wrong theme.
installTheme();

bootstrapApplication(App, appConfig).catch((error) => console.error(error));
