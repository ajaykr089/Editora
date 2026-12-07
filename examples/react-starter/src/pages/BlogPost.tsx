import { Link, useParams } from "react-router";
import { Icon, Skeleton } from "@editora/ui-react";
import { getPublishedPost } from "../api/posts";
import { format } from "../api/orders";
import { PublicPage } from "../components/Site";
import { forDisplay } from "../lib/sanitize";
import { usePageTitle } from "../lib/page";
import { useRequest } from "../lib/use-request";
import { NotFoundContent } from "./NotFound";

export function BlogPost() {
  const { slug = "" } = useParams();
  const { data: post, error } = useRequest(() => getPublishedPost(slug), [slug]);
  usePageTitle(post?.title ?? (error ? "Post not found" : undefined));
  if (error) return <NotFoundContent />;
  return (
    <PublicPage>
      <article className="section wrap narrow">
        <p>
          <Link to="/blog" className="back-link">
            <Icon name="arrow-left" size={16} decorative /> All posts
          </Link>
        </p>
        {post ? (
          <>
            <h1 className="page-title">{post.title}</h1>
            <p className="muted small">
              <time dateTime={post.publishedAt!}>{format.date(post.publishedAt!)}</time> · {post.author}
            </p>
            {/* forDisplay cleans the stored HTML again before it goes into the page. */}
            <div className="prose" dangerouslySetInnerHTML={{ __html: forDisplay(post.body) }} />
          </>
        ) : (
          <div aria-busy="true" aria-label="Loading the post" className="stack">
            <Skeleton count={4} />
          </div>
        )}
      </article>
    </PublicPage>
  );
}
