import { error } from "@sveltejs/kit";
import { getOrder } from "#lib/api/orders.ts";

export async function load({ params, depends }) {
  depends("app:order");
  try {
    return { order: await getOrder(params.id) };
  } catch (problem) {
    error(404, (problem as Error).message);
  }
}
