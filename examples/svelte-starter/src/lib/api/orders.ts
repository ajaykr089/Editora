// Sample orders and dashboard figures. The same every time (a seeded random), so screenshots and tests are stable.
import { ApiError, latency, read, write } from "./store.ts";

export type OrderStatus = "paid" | "pending" | "refunded" | "failed";
export const ORDER_STATUSES: OrderStatus[] = ["paid", "pending", "refunded", "failed"];
export const STATUS_TONE: Record<OrderStatus, "success" | "warning" | "neutral" | "danger"> = {
  paid: "success",
  pending: "warning",
  refunded: "neutral",
  failed: "danger",
};

export type Order = {
  /** The order number without "#", used in addresses: /app/orders/1164 */
  id: string;
  customer: string;
  email: string;
  /** ISO date */
  date: string;
  channel: string;
  total: number;
  status: OrderStatus;
};

const TODAY = new Date("2026-12-01T12:00:00Z");
const DAY = 86_400_000;

function sampleOrders(): Order[] {
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)];
  const customers = [
    "Ada Lovelace", "Grace Hopper", "Alan Turing", "Katherine Johnson", "Linus Pauling", "Hedy Lamarr",
    "Margaret Hamilton", "Tim Berners-Lee", "Radia Perlman", "Barbara Liskov", "Ken Thompson", "Frances Allen",
  ];
  const statuses: OrderStatus[] = ["paid", "paid", "paid", "pending", "refunded", "failed"];
  const channels = ["Web", "Web", "Mobile", "Marketplace"];
  return Array.from({ length: 64 }, (_, i) => {
    const customer = pick(customers);
    return {
      id: String(1100 + 64 - i),
      customer,
      email: `${customer.split(" ")[0].toLowerCase()}@example.com`,
      date: new Date(TODAY.getTime() - Math.floor(rand() * 180) * DAY).toISOString(),
      channel: pick(channels),
      total: Math.round((20 + rand() * 480) * 100) / 100,
      status: pick(statuses),
    };
  }).sort((a, b) => b.date.localeCompare(a.date));
}

const all = () => read("orders", sampleOrders);

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
export const format = {
  money: (n: number) => money.format(n),
  date: (iso: string) => shortDate.format(new Date(iso)),
};

export type OrderQuery = { q?: string; status?: OrderStatus | "all"; page?: number; perPage?: number };
export type OrderPage = { rows: Order[]; total: number; page: number; pages: number };

/** Orders matching a search and a status, one page at a time. */
export async function listOrders({ q = "", status = "all", page = 1, perPage = 12 }: OrderQuery = {}): Promise<OrderPage> {
  await latency();
  const text = q.trim().toLowerCase().replace(/^#/, "");
  const matches = all().filter(
    (o) =>
      (status === "all" || o.status === status) &&
      (!text || o.customer.toLowerCase().includes(text) || o.id.includes(text) || o.email.includes(text)),
  );
  const pages = Math.max(1, Math.ceil(matches.length / perPage));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { rows: matches.slice((current - 1) * perPage, current * perPage), total: matches.length, page: current, pages };
}

export async function getOrder(id: string): Promise<Order> {
  await latency();
  const order = all().find((o) => o.id === id.replace(/^#/, ""));
  if (!order) throw new ApiError("There is no order with that number.", 404);
  return order;
}

export async function setOrderStatus(id: string, status: OrderStatus): Promise<Order> {
  await latency();
  if (!ORDER_STATUSES.includes(status)) throw new ApiError("Pick a status from the list.", 422, { status: "Pick a status from the list." });
  const orders = all();
  const order = orders.find((o) => o.id === id);
  if (!order) throw new ApiError("There is no order with that number.", 404);
  order.status = status;
  write("orders", orders);
  return order;
}

export type Dashboard = {
  metrics: { label: string; value: string; icon: string }[];
  months: { label: string; value: number }[];
  byChannel: { label: string; value: number }[];
  recent: Order[];
};

export async function getDashboard(): Promise<Dashboard> {
  await latency();
  const orders = all();
  const paid = orders.filter((o) => o.status === "paid");
  const last30 = paid.filter((o) => TODAY.getTime() - Date.parse(o.date) <= 30 * DAY);
  const revenue30 = last30.reduce((sum, o) => sum + o.total, 0);

  const months = [];
  // The last six full months: the current month has only just started.
  for (let back = 6; back >= 1; back--) {
    const d = new Date(Date.UTC(TODAY.getUTCFullYear(), TODAY.getUTCMonth() - back, 1));
    const inMonth = paid.filter((o) => {
      const at = new Date(o.date);
      return at.getUTCFullYear() === d.getUTCFullYear() && at.getUTCMonth() === d.getUTCMonth();
    });
    months.push({
      label: d.toLocaleString("en-US", { month: "short", timeZone: "UTC" }),
      value: Math.round(inMonth.reduce((sum, o) => sum + o.total, 0)),
    });
  }

  const channels = [...new Set(orders.map((o) => o.channel))];
  return {
    metrics: [
      { label: "Revenue, 30 days", value: format.money(revenue30), icon: "wallet" },
      { label: "Paid orders, 30 days", value: String(last30.length), icon: "cart" },
      { label: "Average order", value: format.money(last30.length ? revenue30 / last30.length : 0), icon: "receipt" },
      { label: "Pending", value: String(orders.filter((o) => o.status === "pending").length), icon: "inbox" },
    ],
    months,
    byChannel: channels.map((channel) => ({
      label: channel,
      value: Math.round(paid.filter((o) => o.channel === channel).reduce((s, o) => s + o.total, 0)),
    })),
    recent: orders.slice(0, 6),
  };
}
