import { Component, CUSTOM_ELEMENTS_SCHEMA, inject, signal } from "@angular/core";
import { changePassword, MIN_PASSWORD, updateProfile } from "../../api/auth";
import { ApiError, resetSampleData, type FieldErrors } from "../../api/store";
import { Auth } from "../../lib/auth";
import { injectFocusFirstError } from "../../lib/focus-error";

type Message = { tone: "success" | "danger"; text: string };

@Component({
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <header class="page-head">
      <h1>Settings</h1>
      <p class="muted">Your profile, your email notifications and your password.</p>
    </header>

    @if (auth.user(); as user) {
      <ui-card class="narrow-card">
        <h2 class="card-title">Profile</h2>
        <form class="stack" novalidate (submit)="saveProfile($event)">
          @if (profileMessage(); as message) {
            <ui-alert [attr.tone]="message.tone" [attr.title]="message.text" dismissible (close)="profileMessage.set(undefined)"></ui-alert>
          }
          <ui-input name="name" label="Name" required [value]="user.name" autocomplete="name"
            [attr.data-error]="profileErrors().name || null" [attr.validation]="profileErrors().name ? 'error' : null"></ui-input>
          <ui-input name="email" type="email" label="Email" [value]="user.email" readonly
            description="Contact support to change the email you sign in with."></ui-input>
          <fieldset class="switches">
            <legend>Email me about</legend>
            <ui-switch name="notifyOrders" value="yes" [attr.checked]="user.notifyOrders ? '' : null" label="New and refunded orders"></ui-switch>
            <ui-switch name="notifyProduct" value="yes" [attr.checked]="user.notifyProduct ? '' : null" label="Product news"></ui-switch>
          </fieldset>
          <div class="form-actions">
            <ui-button type="submit" [attr.loading]="profileSaving() ? '' : null">Save settings</ui-button>
          </div>
        </form>
      </ui-card>
    }

    <ui-card class="narrow-card">
      <h2 class="card-title">Password</h2>
      <form class="stack" novalidate (submit)="savePassword($event)">
        @if (passwordMessage(); as message) {
          <ui-alert [attr.tone]="message.tone" [attr.title]="message.text" dismissible (close)="passwordMessage.set(undefined)"></ui-alert>
        }
        <ui-password-field name="current" label="Current password" autocomplete="current-password" required revealable
          [attr.data-error]="passwordErrors().current || null" [attr.validation]="passwordErrors().current ? 'error' : null"></ui-password-field>
        <ui-password-field name="next" label="New password" autocomplete="new-password" required show-strength revealable
          [attr.minlength]="minPassword" [attr.description]="'At least ' + minPassword + ' characters.'"
          [attr.data-error]="passwordErrors().next || null" [attr.validation]="passwordErrors().next ? 'error' : null"></ui-password-field>
        <div class="form-actions">
          <ui-button type="submit" [attr.loading]="passwordSaving() ? '' : null">Change password</ui-button>
        </div>
      </form>
    </ui-card>

    <ui-card class="narrow-card">
      <h2 class="card-title">Sample data</h2>
      <p class="muted">
        This starter keeps its data in your browser. Put the sample orders, posts and accounts back as they were; you
        will be signed out.
      </p>
      <div class="form-actions">
        <ui-button variant="secondary" (click)="reset()">Reset the sample data</ui-button>
      </div>
    </ui-card>
  `,
})
export default class Settings {
  readonly auth = inject(Auth);
  readonly #focusFirstError = injectFocusFirstError();
  readonly minPassword = MIN_PASSWORD;
  readonly profileErrors = signal<FieldErrors>({});
  readonly profileMessage = signal<Message | undefined>(undefined);
  readonly profileSaving = signal(false);
  readonly passwordErrors = signal<FieldErrors>({});
  readonly passwordMessage = signal<Message | undefined>(undefined);
  readonly passwordSaving = signal(false);

  // The Editora fields are form controls, so FormData reads them like native inputs. A switch that is off
  // sends nothing, like a checkbox.
  async saveProfile(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    this.profileSaving.set(true);
    this.profileErrors.set({});
    this.profileMessage.set(undefined);
    try {
      this.auth.setUser(
        await updateProfile({
          name: String(data.get("name") ?? ""),
          notifyOrders: data.has("notifyOrders"),
          notifyProduct: data.has("notifyProduct"),
        }),
      );
      this.profileMessage.set({ tone: "success", text: "Settings saved." });
    } catch (problem) {
      if (problem instanceof ApiError) {
        this.profileErrors.set(problem.fields);
        this.#focusFirstError(form);
      }
      this.profileMessage.set({ tone: "danger", text: problem instanceof Error ? problem.message : "Not saved. Try again." });
    } finally {
      this.profileSaving.set(false);
    }
  }

  async savePassword(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    this.passwordSaving.set(true);
    this.passwordErrors.set({});
    this.passwordMessage.set(undefined);
    try {
      await changePassword(String(data.get("current") ?? ""), String(data.get("next") ?? ""));
      form.reset();
      this.passwordMessage.set({ tone: "success", text: "Password changed." });
    } catch (problem) {
      if (problem instanceof ApiError) {
        this.passwordErrors.set(problem.fields);
        this.#focusFirstError(form);
      }
      this.passwordMessage.set({ tone: "danger", text: problem instanceof Error ? problem.message : "Not changed. Try again." });
    } finally {
      this.passwordSaving.set(false);
    }
  }

  reset(): void {
    resetSampleData();
    location.assign("/sign-in");
  }
}
