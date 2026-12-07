import { Component, CUSTOM_ELEMENTS_SCHEMA } from "@angular/core";
import { Brand } from "./brand";
import { ThemeToggle } from "./theme-toggle";

/** The sign-in and sign-up pages: the logo, the card, and a way home. */
@Component({
  selector: "app-auth-page",
  imports: [Brand, ThemeToggle],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <main id="main" tabindex="-1" class="auth-main">
      <div class="auth-top">
        <app-brand />
        <app-theme-toggle />
      </div>
      <ui-card class="auth-card">
        <ng-content />
      </ui-card>
    </main>
  `,
  host: { style: "display: contents" },
})
export class AuthPage {}
