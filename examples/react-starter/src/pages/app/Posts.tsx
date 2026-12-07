import { useState } from "react";
import { Link, useLocation } from "react-router";
import { Alert, Badge, Button, Card, EmptyState, Icon, Skeleton } from "@editora/ui-react";
import { listPosts } from "../../api/posts";
import { format } from "../../api/orders";
import { usePageTitle } from "../../lib/page";
import { useRequest } from "../../lib/use-request";

export function Posts() {
  usePageTitle("Posts");
  const { data: posts, error } = useRequest(() => listPosts(), []);
  // A message passed by the page we came from, such as "The post was deleted."
  const { state } = useLocation() as { state?: { message?: string } };
  const [message, setMessage] = useState(state?.message);
  return (
    <>
      <header className="page-head with-actions">
        <div>
          <h1>Posts</h1>
          <p className="muted">Published posts appear on the blog; drafts stay here.</p>
        </div>
        <Button href="/app/posts/new">
          <Icon slot="prefix" name="plus" decorative /> New post
        </Button>
      </header>
      {message ? <Alert tone="success" title={message} dismissible onClose={() => setMessage(undefined)} /> : null}
      <Card>
        {error ? (
          <p role="alert">The posts did not load: {error.message}</p>
        ) : !posts ? (
          <Skeleton count={4} aria-label="Loading posts" />
        ) : posts.length === 0 ? (
          <EmptyState title="No posts yet" description="Write the first one; it stays a draft until you publish it." />
        ) : (
          <div className="table-scroll" role="region" aria-label="Posts" tabIndex={0}>
            <table className="lines">
              <thead>
                <tr>
                  <th scope="col">Title</th>
                  <th scope="col">Status</th>
                  <th scope="col">Updated</th>
                </tr>
              </thead>
              <tbody>
                {posts.map((post) => (
                  <tr key={post.id}>
                    <th scope="row">
                      <Link to={`/app/posts/${post.id}`}>{post.title}</Link>
                    </th>
                    <td>
                      <Badge tone={post.status === "published" ? "success" : "neutral"}>{post.status}</Badge>
                    </td>
                    <td>{format.date(post.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
