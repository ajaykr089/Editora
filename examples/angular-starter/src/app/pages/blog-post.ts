import { Component, CUSTOM_ELEMENTS_SCHEMA, computed, effect, inject, input, resource } from "@angular/core";
import { DomSanitizer, Title } from "@angular/platform-browser";
import { RouterLink } from "@angular/router";
import { PublicPage } from "../components/public-page";
import { NotFoundContent } from "../components/not-found-content";
import { getPublishedPost } from "../api/posts";
import { format } from "../api/orders";
import { forDisplay } from "../lib/sanitize";

@Component({
  imports: [PublicPage, NotFoundContent, RouterLink],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    @if (post.error()) {
      <app-not-found-content />
    } @else {
      <app-public-page>
        <article class="section wrap narrow">
          <p>
            <a routerLink="/blog" class="back-link"><ui-icon name="arrow-left" size="16" decorative></ui-icon> All posts</a>
          </p>
          @if (post.hasValue()) {
            <h1 class="page-title">{{ post.value().title }}</h1>
            <p class="muted small">
              <time [attr.datetime]="post.value().publishedAt">{{ format.date(post.value().publishedAt!) }}</time> · {{ post.value().author }}
            </p>
            <!-- forDisplay cleans the stored HTML with DOMPurify. Angular's built-in sanitizer would run again and drop
                 what it keeps on purpose (text-align, the table's scroll region), so it is told the HTML is already safe. -->
            <div class="prose" [innerHTML]="body()"></div>
          } @else {
            <div aria-busy="true" aria-label="Loading the post" class="stack"><ui-skeleton count="4"></ui-skeleton></div>
          }
        </article>
      </app-public-page>
    }
  `,
})
export default class BlogPost {
  readonly slug = input.required<string>();
  readonly post = resource({ params: () => this.slug(), loader: ({ params }) => getPublishedPost(params) });
  readonly #sanitizer = inject(DomSanitizer);
  readonly body = computed(() =>
    this.#sanitizer.bypassSecurityTrustHtml(this.post.hasValue() ? forDisplay(this.post.value().body) : ""),
  );
  readonly format = format;

  constructor() {
    const title = inject(Title);
    effect(() => {
      if (this.post.hasValue()) title.setTitle(`${this.post.value().title} · Acme`);
      else if (this.post.error()) title.setTitle("Post not found · Acme");
    });
  }
}
