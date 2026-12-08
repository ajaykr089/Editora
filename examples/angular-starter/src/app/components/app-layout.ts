import { Component, CUSTOM_ELEMENTS_SCHEMA, computed, inject } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { NavigationEnd, Router, RouterOutlet } from "@angular/router";
import { filter, map } from "rxjs";
import "../app-elements";
import { Auth } from "../lib/auth";
import { Brand } from "./brand";
import { ThemeToggle } from "./theme-toggle";

// The sidebar's links: ui-sidebar takes them as JSON in its `items` attribute, and its links send the
// `navigate` event that the App component hands to the router.
const NAV = [
  { value: "dashboard", label: "Dashboard", href: "/app", icon: "dashboard", section: "Overview" },
  { value: "orders", label: "Orders", href: "/app/orders", icon: "cart", section: "Store" },
  { value: "posts", label: "Posts", href: "/app/posts", icon: "file-text", section: "Store" },
  { value: "workflow", label: "Workflow", href: "/app/workflow", icon: "workflow", section: "Store" },
  { value: "settings", label: "Settings", href: "/app/settings", icon: "settings", section: "Account" },
];

@Component({
  imports: [RouterOutlet, Brand, ThemeToggle],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <a class="skip-link" href="#main">Skip to content</a>
    <ui-layout variant="shell" sidebar-label="App">
      <ui-app-header slot="header" bordered show-menu-button="narrow">
        <div slot="start"><app-brand to="/app" /></div>
        <div slot="end" class="app-actions">
          <ui-button href="/" variant="ghost" size="sm">View the site</ui-button>
          <app-theme-toggle />
          @if (auth.user(); as user) {
            <ui-avatar [attr.initials]="initials()" size="sm" variant="soft" [attr.alt]="user.name"></ui-avatar>
          }
          <ui-button variant="ghost" size="sm" (click)="signOut()"><ui-icon slot="prefix" name="logout" decorative></ui-icon>Sign out</ui-button>
        </div>
      </ui-app-header>
      <ui-sidebar slot="sidebar" variant="minimal" aria-label="App" [attr.value]="current()" [attr.items]="items"></ui-sidebar>
      <main slot="content" id="main" tabindex="-1" class="app-content">
        <div class="app-page">
          <router-outlet />
        </div>
      </main>
    </ui-layout>
  `,
  host: { style: "display: contents" },
})
export default class AppLayout {
  readonly auth = inject(Auth);
  readonly #router = inject(Router);
  readonly items = JSON.stringify(NAV);
  readonly #path = toSignal(
    this.#router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.#router.url.split(/[?#]/)[0]),
    ),
    { initialValue: this.#router.url.split(/[?#]/)[0] },
  );
  /** The entry for this address: the longest one it starts with, so /app/orders/1101 is under Orders. */
  readonly current = computed(() => {
    const path = this.#path();
    return (
      [...NAV].sort((a, b) => b.href.length - a.href.length).find((entry) => path === entry.href || path.startsWith(`${entry.href}/`))
        ?.value ?? "dashboard"
    );
  });
  readonly initials = computed(() =>
    (this.auth.user()?.name ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0])
      .slice(0, 2)
      .join("")
      .toUpperCase(),
  );

  async signOut(): Promise<void> {
    await this.auth.signOut();
    await this.#router.navigateByUrl("/sign-in", { replaceUrl: true });
  }
}
