import { listPosts } from "#lib/api/posts.ts";

export const load = () => ({ posts: listPosts() });
