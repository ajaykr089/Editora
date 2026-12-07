import { Component, CUSTOM_ELEMENTS_SCHEMA, computed, inject, input, signal } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { AuthPage } from "../components/auth-page";
import { ApiError } from "../api/store";
import { Auth, safeNext } from "../lib/auth";

@Component({
  imports: [AuthPage, RouterLink],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <app-auth-page>
      <div>
        <h1>Sign in</h1>
        <p class="muted">Welcome back. Sign in to see your orders.</p>
      </div>
      <ui-alert tone="info" variant="soft" title="Demo account">
        Sign in with <strong>demo&#64;example.com</strong> and the password <strong>editora-demo</strong>.
      </ui-alert>
      @if (error()) {
        <ui-alert tone="danger" [attr.title]="error()" role="alert"></ui-alert>
      }
      <!-- Editora's fields are form controls: FormData reads them like native inputs, and the browser checks
           required and type="email" before submit runs. -->
      <form class="stack" (submit)="submit($event)">
        <ui-input name="email" type="email" label="Email" value="demo@example.com" autocomplete="email" required></ui-input>
        <ui-password-field name="password" label="Password" autocomplete="current-password" required revealable></ui-password-field>
        <ui-button type="submit" block [attr.loading]="busy() ? '' : null">Sign in</ui-button>
      </form>
      <p class="muted small">No account yet? <a routerLink="/sign-up" [queryParams]="next() ? { next: target() } : {}">Create one</a></p>
    </app-auth-page>
  `,
})
export default class SignIn {
  /** ?next=, the page to return to. */
  readonly next = input<string>();
  readonly target = computed(() => safeNext(this.next()));
  readonly error = signal("");
  readonly busy = signal(false);
  readonly #auth = inject(Auth);
  readonly #router = inject(Router);

  async submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.target as HTMLFormElement);
    this.error.set("");
    this.busy.set(true);
    try {
      await this.#auth.signIn(String(data.get("email")), String(data.get("password")));
      await this.#router.navigateByUrl(this.target(), { replaceUrl: true });
    } catch (problem) {
      this.error.set(problem instanceof ApiError ? problem.message : "Something went wrong. Try again.");
    } finally {
      this.busy.set(false);
    }
  }
}
