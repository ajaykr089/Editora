import { Component, DestroyRef, inject } from "@angular/core";
import { NavigationEnd, Router, RouterOutlet } from "@angular/router";
import { filter } from "rxjs";

@Component({
  selector: "app-root",
  imports: [RouterOutlet],
  template: `<router-outlet />`,
  host: {
    // Editora's links (sidebar, pagination, link buttons, list items) send a cancelable `navigate` event
    // before the browser follows them. Taking it here sends every one of them through the Angular router.
    "(document:navigate)": "onNavigate($event)",
  },
})
export class App {
  readonly #router = inject(Router);

  constructor() {
    // After moving to another page, focus goes to its main region, so a screen reader starts reading the
    // new page and the keyboard starts from its top, as with a full page load.
    let previous = "";
    const sub = this.#router.events.pipe(filter((event) => event instanceof NavigationEnd)).subscribe((event) => {
      const path = event.urlAfterRedirects.split(/[?#]/)[0];
      const moved = previous !== "" && path !== previous; // only the query changed: a filter, not a new page
      previous = path;
      if (moved) requestAnimationFrame(() => document.querySelector<HTMLElement>("main")?.focus({ preventScroll: true }));
    });
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  onNavigate(event: Event): void {
    const href = (event as CustomEvent<{ href?: string }>).detail?.href;
    if (!href) return;
    const url = new URL(href, location.href);
    if (url.origin !== location.origin) return;
    event.preventDefault();
    void this.#router.navigateByUrl(url.pathname + url.search + url.hash);
  }
}
