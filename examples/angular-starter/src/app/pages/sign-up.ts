import { Component, CUSTOM_ELEMENTS_SCHEMA, computed, inject, input, signal } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { AuthPage } from "../components/auth-page";
import { MIN_PASSWORD } from "../api/auth";
import { ApiError, type FieldErrors } from "../api/store";
import { Auth, safeNext } from "../lib/auth";
import { injectFocusFirstError } from "../lib/focus-error";

@Component({
  imports: [AuthPage, RouterLink],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <app-auth-page>
      <div>
        <h1>Create your account</h1>
        <p class="muted">Free to start. No card needed.</p>
      </div>
      @if (error()) {
        <ui-alert tone="danger" [attr.title]="error()" role="alert"></ui-alert>
      }
      <!-- novalidate: the server's messages, shown under each field, say what to fix. -->
      <form class="stack" novalidate (submit)="submit($event)">
        <ui-input name="name" label="Name" autocomplete="name" required
          [attr.data-error]="errors().name || null" [attr.validation]="errors().name ? 'error' : null"></ui-input>
        <ui-input name="email" type="email" label="Email" autocomplete="email" required
          [attr.data-error]="errors().email || null" [attr.validation]="errors().email ? 'error' : null"></ui-input>
        <ui-password-field
          name="password"
          label="Password"
          autocomplete="new-password"
          required
          [attr.minlength]="minPassword"
          [attr.description]="'At least ' + minPassword + ' characters.'"
          show-strength
          revealable
          [attr.data-error]="errors().password || null"
          [attr.validation]="errors().password ? 'error' : null"
        ></ui-password-field>
        <div>
          <ui-checkbox name="terms" value="yes" required
            [attr.invalid]="errors().terms ? '' : null" [attr.aria-describedby]="errors().terms ? 'terms-error' : null">
            I accept the <a routerLink="/" fragment="faq">terms</a> and the <a routerLink="/" fragment="faq">privacy policy</a>
          </ui-checkbox>
          @if (errors().terms) {
            <p id="terms-error" class="field-error">{{ errors().terms }}</p>
          }
        </div>
        <ui-button type="submit" block [attr.loading]="busy() ? '' : null">Create account</ui-button>
      </form>
      <p class="muted small">Already have an account? <a routerLink="/sign-in" [queryParams]="next() ? { next: target() } : {}">Sign in</a></p>
    </app-auth-page>
  `,
})
export default class SignUp {
  readonly next = input<string>();
  readonly target = computed(() => safeNext(this.next()));
  readonly minPassword = MIN_PASSWORD;
  readonly error = signal("");
  readonly errors = signal<FieldErrors>({});
  readonly busy = signal(false);
  readonly #auth = inject(Auth);
  readonly #router = inject(Router);
  readonly #focusFirstError = injectFocusFirstError();

  async submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    this.error.set("");
    this.errors.set({});
    this.busy.set(true);
    try {
      await this.#auth.signUp({
        name: String(data.get("name") ?? ""),
        email: String(data.get("email") ?? ""),
        password: String(data.get("password") ?? ""),
        terms: data.has("terms"),
      });
      await this.#router.navigateByUrl(this.target(), { replaceUrl: true });
    } catch (problem) {
      if (problem instanceof ApiError) {
        this.errors.set(problem.fields);
        this.error.set(problem.message);
        this.#focusFirstError(form);
      } else this.error.set("Something went wrong. Try again.");
    } finally {
      this.busy.set(false);
    }
  }
}
