import { type ApplicationConfig, Injectable, inject, provideBrowserGlobalErrorListeners } from "@angular/core";
import { Title } from "@angular/platform-browser";
import {
  provideRouter,
  type RouterStateSnapshot,
  TitleStrategy,
  withComponentInputBinding,
  withInMemoryScrolling,
} from "@angular/router";
import { routes } from "./app.routes";

/** "Orders · Acme" in the tab, from each route's title. */
@Injectable()
class AcmeTitle extends TitleStrategy {
  readonly #title = inject(Title);
  override updateTitle(snapshot: RouterStateSnapshot): void {
    const title = this.buildTitle(snapshot);
    if (title) this.#title.setTitle(`${title} · Acme`);
  }
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // withComponentInputBinding: a route's :id and ?q arrive as the page's inputs.
    provideRouter(routes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: "enabled", anchorScrolling: "enabled" })),
    { provide: TitleStrategy, useClass: AcmeTitle },
  ],
};
