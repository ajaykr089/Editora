import { listPosts } from "#lib/api/posts.ts";

// The list is not awaited: the page shows at once, with placeholders until the posts arrive.
export const load = () => ({ posts: listPosts("published") });
