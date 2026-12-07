import { Component, CUSTOM_ELEMENTS_SCHEMA, inject } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { PublicPage } from "./public-page";

/** The 404 page, also shown for a blog address with no post. */
@Component({
  selector: "app-not-found-content",
  imports: [PublicPage, RouterLink],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <app-public-page>
      <section class="section wrap narrow not-found">
        <p class="eyebrow">404</p>
        <h1 class="page-title">This page is not here</h1>
        <p class="lede">The address may be mistyped, or the page has moved. Search the blog or go somewhere else.</p>
        <form role="search" class="toolbar" (submit)="search($event)">
          <ui-input type="search" name="q" label="Search the blog" placeholder="A word from the post"></ui-input>
          <ui-button type="submit" variant="secondary">Search</ui-button>
        </form>
        <ul class="link-list">
          <li><a routerLink="/">Home</a></li>
          <li><a routerLink="/blog">Blog</a></li>
          <li><a routerLink="/" fragment="pricing">Pricing</a></li>
          <li><a routerLink="/sign-in">Sign in</a></li>
        </ul>
      </section>
    </app-public-page>
  `,
})
export class NotFoundContent {
  readonly #router = inject(Router);
  search(event: SubmitEvent): void {
    event.preventDefault();
    const q = String(new FormData(event.target as HTMLFormElement).get("q") ?? "").trim();
    void this.#router.navigate(["/blog"], q ? { queryParams: { q } } : {});
  }
}
