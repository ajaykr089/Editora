import { Component, CUSTOM_ELEMENTS_SCHEMA } from "@angular/core";
import { setTheme } from "../lib/theme";
import { injectIsDark } from "../lib/theme-state";

@Component({
  selector: "app-theme-toggle",
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <ui-button variant="ghost" size="sm" [attr.aria-label]="dark() ? 'Use the light theme' : 'Use the dark theme'" (click)="toggle()">
      <ui-icon [attr.name]="dark() ? 'sun' : 'moon'" decorative></ui-icon>
    </ui-button>
  `,
  host: { style: "display: contents" },
})
export class ThemeToggle {
  readonly dark = injectIsDark();
  toggle(): void {
    setTheme(this.dark() ? "light" : "dark");
  }
}
