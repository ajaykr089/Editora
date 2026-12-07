import { Component, CUSTOM_ELEMENTS_SCHEMA, inject } from "@angular/core";
import { RouterLink } from "@angular/router";
import { Auth } from "../lib/auth";
import { Brand } from "./brand";
import { ThemeToggle } from "./theme-toggle";

/** The public pages' header and footer around the page's own content. */
@Component({
  selector: "app-public-page",
  imports: [RouterLink, Brand, ThemeToggle],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <a class="skip-link" href="#main">Skip to content</a>
    <header class="site-header">
      <div class="site-header-inner wrap">
        <app-brand />
        <nav class="site-nav" aria-label="Main">
          <a routerLink="/" fragment="features">Features</a>
          <a routerLink="/" fragment="pricing">Pricing</a>
          <a routerLink="/" fragment="faq">FAQ</a>
          <a routerLink="/blog">Blog</a>
        </nav>
        <div class="site-actions">
          <app-theme-toggle />
          @if (auth.user()) {
            <ui-button href="/app" size="sm">Open the app</ui-button>
          } @else {
            <ui-button href="/sign-in" variant="ghost" size="sm">Sign in</ui-button>
            <ui-button href="/sign-up" size="sm">Get started</ui-button>
          }
        </div>
      </div>
    </header>
    <main id="main" tabindex="-1">
      <ng-content />
    </main>
    <footer class="site-footer">
      <div class="site-footer-inner wrap">
        <app-brand />
        <nav aria-label="Footer">
          <a routerLink="/" fragment="features">Features</a>
          <a routerLink="/" fragment="pricing">Pricing</a>
          <a routerLink="/blog">Blog</a>
          <a routerLink="/sign-in">Sign in</a>
        </nav>
        <p class="muted">© 2026 Acme. A starter built with Editora.</p>
      </div>
    </footer>
  `,
  host: { style: "display: contents" },
})
export class PublicPage {
  readonly auth = inject(Auth);
}
