import { error } from "@sveltejs/kit";
import { getPost } from "#lib/api/posts.ts";

export async function load({ params }) {
  try {
    return { post: await getPost(params.id) };
  } catch (problem) {
    error(404, (problem as Error).message);
  }
}
