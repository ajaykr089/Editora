// Sample data for the admin pages. The same every run (a seeded random), so pages and tests are stable.
// Replace with queries to your database.

function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const rand = seeded(42);
const pick = (list) => list[Math.floor(rand() * list.length)];

const CUSTOMERS = [
  "Ada Lovelace", "Grace Hopper", "Alan Turing", "Katherine Johnson", "Linus Pauling", "Hedy Lamarr",
  "Margaret Hamilton", "Tim Berners-Lee", "Radia Perlman", "Barbara Liskov", "Ken Thompson", "Frances Allen",
];
const STATUSES = ["paid", "paid", "paid", "pending", "refunded", "failed"];
const CHANNELS = ["Web", "Web", "Mobile", "Marketplace"];

const today = new Date("2026-12-01T12:00:00Z");

export const orders = Array.from({ length: 64 }, (_, i) => {
  const date = new Date(today.getTime() - Math.floor(rand() * 180) * 86400000);
  const customer = pick(CUSTOMERS);
  return {
    id: `#${String(1100 + 64 - i)}`,
    customer,
    email: `${customer.split(" ")[0].toLowerCase()}@example.com`,
    date,
    channel: pick(CHANNELS),
    total: Math.round((20 + rand() * 480) * 100) / 100,
    status: pick(STATUSES),
  };
}).sort((a, b) => b.date - a.date);

export const STATUS_TONE = { paid: "success", pending: "warning", refunded: "neutral", failed: "danger" };

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
export const format = { money: (n) => money.format(n), date: (d) => shortDate.format(d) };

export function dashboard() {
  const paid = orders.filter((o) => o.status === "paid");
  const last30 = paid.filter((o) => today - o.date <= 30 * 86400000);
  const revenue30 = last30.reduce((sum, o) => sum + o.total, 0);

  const months = [];
  // The last six full months: the current month has only just started.
  for (let back = 6; back >= 1; back--) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - back, 1));
    const label = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
    const value = paid
      .filter((o) => o.date.getUTCFullYear() === d.getUTCFullYear() && o.date.getUTCMonth() === d.getUTCMonth())
      .reduce((sum, o) => sum + o.total, 0);
    months.push({ label, value: Math.round(value) });
  }

  const byChannel = CHANNELS.filter((c, i) => CHANNELS.indexOf(c) === i).map((channel) => ({
    label: channel,
    value: Math.round(paid.filter((o) => o.channel === channel).reduce((s, o) => s + o.total, 0)),
  }));

  return {
    metrics: [
      { label: "Revenue, 30 days", value: format.money(revenue30), icon: "wallet" },
      { label: "Paid orders, 30 days", value: String(last30.length), icon: "cart" },
      { label: "Average order", value: format.money(last30.length ? revenue30 / last30.length : 0), icon: "receipt" },
      { label: "Pending", value: String(orders.filter((o) => o.status === "pending").length), icon: "inbox" },
    ],
    months,
    byChannel,
    recent: orders.slice(0, 6),
  };
}

export const ORDER_STATUSES = ["paid", "pending", "refunded", "failed"];

/** One order by its number, with or without the "#": "1101" or "#1101". */
export function findOrder(number) {
  const id = `#${String(number ?? "").replace(/^#/, "")}`;
  return orders.find((o) => o.id === id) ?? null;
}

export function setOrderStatus(order, status) {
  if (!ORDER_STATUSES.includes(status)) return false;
  order.status = status;
  return true;
}

/** Orders filtered by search text and status, one page at a time. */
export function findOrders({ q = "", status = "all", page = 1, perPage = 12 } = {}) {
  const text = String(q).trim().toLowerCase();
  const matches = orders.filter(
    (o) =>
      (status === "all" || o.status === status) &&
      (!text || o.customer.toLowerCase().includes(text) || o.id.includes(text) || o.email.includes(text)),
  );
  const pages = Math.max(1, Math.ceil(matches.length / perPage));
  const current = Math.min(Math.max(1, Number(page) || 1), pages);
  return {
    rows: matches.slice((current - 1) * perPage, current * perPage),
    total: matches.length,
    page: current,
    pages,
  };
}
