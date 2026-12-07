import { Component, CUSTOM_ELEMENTS_SCHEMA, resource, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { listPosts } from "../../api/posts";
import { format } from "../../api/orders";

@Component({
  imports: [RouterLink],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <header class="page-head with-actions">
      <div>
        <h1>Posts</h1>
        <p class="muted">Published posts appear on the blog; drafts stay here.</p>
      </div>
      <ui-button href="/app/posts/new"><ui-icon slot="prefix" name="plus" decorative></ui-icon> New post</ui-button>
    </header>
    @if (message()) {
      <ui-alert tone="success" [attr.title]="message()" dismissible (close)="message.set(undefined)"></ui-alert>
    }
    <ui-card>
      @if (posts.error(); as error) {
        <p role="alert">The posts did not load: {{ error.message }}</p>
      } @else if (!posts.hasValue()) {
        <ui-skeleton count="4" aria-label="Loading posts"></ui-skeleton>
      } @else if (posts.value().length === 0) {
        <ui-empty-state title="No posts yet" description="Write the first one; it stays a draft until you publish it."></ui-empty-state>
      } @else {
        <div class="table-scroll" role="region" aria-label="Posts" tabindex="0">
          <table class="lines">
            <thead>
              <tr>
                <th scope="col">Title</th>
                <th scope="col">Status</th>
                <th scope="col">Updated</th>
              </tr>
            </thead>
            <tbody>
              @for (post of posts.value(); track post.id) {
                <tr>
                  <th scope="row"><a [routerLink]="['/app/posts', post.id]">{{ post.title }}</a></th>
                  <td><ui-badge [attr.tone]="post.status === 'published' ? 'success' : 'neutral'" [attr.text]="post.status"></ui-badge></td>
                  <td>{{ format.date(post.updatedAt) }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </ui-card>
  `,
})
export default class Posts {
  readonly posts = resource({ loader: () => listPosts() });
  // A message passed by the page we came from, such as "The post was deleted."
  readonly message = signal<string | undefined>((history.state as { message?: string } | null)?.message);
  readonly format = format;
}
