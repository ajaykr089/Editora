import { Link, useSearchParams } from "react-router";
import { EmptyState, Skeleton } from "@editora/ui-react";
import { excerpt, listPosts } from "../api/posts";
import { format } from "../api/orders";
import { PublicPage } from "../components/Site";
import { usePageTitle } from "../lib/page";
import { useRequest } from "../lib/use-request";

export function Blog() {
  usePageTitle("Blog");
  const [params] = useSearchParams();
  const q = (params.get("q") ?? "").trim().toLowerCase();
  const { data: all, error } = useRequest(() => listPosts("published"), []);
  const posts = all?.filter((post) => !q || `${post.title} ${excerpt(post, 2000)}`.toLowerCase().includes(q));
  return (
    <PublicPage>
      <section className="section wrap narrow">
        <p className="eyebrow">Blog</p>
        <h1 className="page-title">News and guides</h1>
        <p className="lede">Written in the admin area with the Editora editor.</p>
        {q ? (
          <p>
            Posts that mention “{params.get("q")}”. <Link to="/blog">Show all posts</Link>
          </p>
        ) : null}
        {error ? (
          <EmptyState title="The posts did not load" description={error.message} />
        ) : !posts ? (
          <div aria-busy="true" aria-label="Loading posts" className="stack">
            <Skeleton count={3} />
          </div>
        ) : posts.length ? (
          <ul className="post-list">
            {posts.map((post) => (
              <li key={post.id}>
                <article className="post-teaser">
                  <p className="muted small">
                    <time dateTime={post.publishedAt!}>{format.date(post.publishedAt!)}</time> · {post.author}
                  </p>
                  <h2>
                    <Link to={`/blog/${post.slug}`}>{post.title}</Link>
                  </h2>
                  <p>{excerpt(post)}</p>
                </article>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title={q ? "No posts match" : "No posts yet"}
            description={q ? "Try other words, or show all posts." : "Published posts appear here."}
          />
        )}
      </section>
    </PublicPage>
  );
}
