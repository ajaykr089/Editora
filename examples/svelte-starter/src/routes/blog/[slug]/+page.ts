import { error } from "@sveltejs/kit";
import { getPublishedPost } from "#lib/api/posts.ts";

// A missing post is a 404: SvelteKit shows src/routes/+error.svelte.
export async function load({ params }) {
  try {
    return { post: await getPublishedPost(params.slug) };
  } catch (problem) {
    error(404, (problem as Error).message);
  }
}
