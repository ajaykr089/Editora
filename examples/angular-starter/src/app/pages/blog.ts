import { Component, CUSTOM_ELEMENTS_SCHEMA, computed, input, resource } from "@angular/core";
import { RouterLink } from "@angular/router";
import { PublicPage } from "../components/public-page";
import { excerpt, listPosts } from "../api/posts";
import { format } from "../api/orders";

@Component({
  imports: [PublicPage, RouterLink],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <app-public-page>
      <section class="section wrap narrow">
        <p class="eyebrow">Blog</p>
        <h1 class="page-title">News and guides</h1>
        <p class="lede">Written in the admin area with the Editora editor.</p>
        @if (query()) {
          <p>Posts that mention “{{ query() }}”. <a routerLink="/blog">Show all posts</a></p>
        }

        @if (all.error(); as error) {
          <ui-empty-state title="The posts did not load" [attr.description]="error.message"></ui-empty-state>
        } @else if (posts(); as posts) {
          @if (posts.length) {
            <ul class="post-list">
              @for (post of posts; track post.id) {
                <li>
                  <article class="post-teaser">
                    <p class="muted small">
                      <time [attr.datetime]="post.publishedAt">{{ format.date(post.publishedAt!) }}</time> · {{ post.author }}
                    </p>
                    <h2><a [routerLink]="['/blog', post.slug]">{{ post.title }}</a></h2>
                    <p>{{ excerpt(post) }}</p>
                  </article>
                </li>
              }
            </ul>
          } @else {
            <ui-empty-state
              [attr.title]="query() ? 'No posts match' : 'No posts yet'"
              [attr.description]="query() ? 'Try other words, or show all posts.' : 'Published posts appear here.'"
            ></ui-empty-state>
          }
        } @else {
          <div aria-busy="true" aria-label="Loading posts" class="stack"><ui-skeleton count="3"></ui-skeleton></div>
        }
      </section>
    </app-public-page>
  `,
})
export default class Blog {
  /** ?q=, from the address (withComponentInputBinding). */
  readonly q = input<string>();
  readonly query = computed(() => (this.q() ?? "").trim());
  readonly all = resource({ loader: () => listPosts("published") });
  readonly posts = computed(() => {
    if (!this.all.hasValue()) return undefined;
    const q = this.query().toLowerCase();
    return this.all.value().filter((post) => !q || `${post.title} ${excerpt(post, 2000)}`.toLowerCase().includes(q));
  });
  readonly format = format;
  readonly excerpt = excerpt;
}
