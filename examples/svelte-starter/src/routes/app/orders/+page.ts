import { listOrders, type OrderStatus } from "#lib/api/orders.ts";

// The search, the status and the page live in the address (?q=&status=&page=), so a filtered list can be
// bookmarked or shared and the Back button undoes a filter. SvelteKit runs this again when they change.
export function load({ url }) {
  const q = url.searchParams.get("q") ?? "";
  const status = (url.searchParams.get("status") ?? "all") as OrderStatus | "all";
  const page = Number(url.searchParams.get("page") ?? 1) || 1;
  return { q, status, orders: listOrders({ q, status, page }) };
}
