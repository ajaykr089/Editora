// The orders list. The search, the status and the page live in the address (?q=&status=&page=), so a
// filtered list can be bookmarked or shared and the Back button undoes a filter.
import { Link, useSearchParams } from "react-router";
import { Badge, Card, EmptyState, Input, Pagination, Select } from "@editora/ui-react";
import { format, listOrders, ORDER_STATUSES, STATUS_TONE, type OrderStatus } from "../../api/orders";
import { usePageTitle } from "../../lib/page";
import { useRequest } from "../../lib/use-request";

export function Orders() {
  usePageTitle("Orders");
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const status = (params.get("status") ?? "all") as OrderStatus | "all";
  const page = Number(params.get("page") ?? 1) || 1;
  const { data, error, loading } = useRequest(() => listOrders({ q, status, page }), [q, status, page]);

  /** Changes the filters; any change starts again from page 1. */
  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (!value || value === "all") next.delete(key);
      else next.set(key, value);
    }
    if (!("page" in changes)) next.delete("page");
    setParams(next, { replace: "q" in changes }); // typing does not fill the history
  };

  const hrefTemplate = `/app/orders?${new URLSearchParams({ ...(q && { q }), ...(status !== "all" && { status }) }).toString()}${q || status !== "all" ? "&" : ""}page={page}`;

  return (
    <>
      <header className="page-head">
        <h1>Orders</h1>
        <p className="muted" aria-live="polite">
          {data ? `${data.total} ${data.total === 1 ? "order" : "orders"}${q || status !== "all" ? " match" : ""}` : "Loading orders…"}
        </p>
      </header>
      <Card>
        <search className="toolbar">
          <Input
            type="search"
            label="Search"
            placeholder="Name, email or order number"
            value={q}
            debounce={250}
            onDebouncedInput={(value: string) => update({ q: value })}
            clearable
          />
          <Select label="Status" value={status} onValueChange={(value: string) => update({ status: value })}>
            <option value="all">All statuses</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s[0].toUpperCase() + s.slice(1)}
              </option>
            ))}
          </Select>
        </search>

        {error ? <p role="alert">The orders did not load: {error.message}</p> : null}

        {data && data.rows.length === 0 ? (
          <EmptyState title="No orders match" description="Try another name or number, or show every status." />
        ) : (
          <div className="table-scroll" role="region" aria-label="Orders" tabIndex={0} aria-busy={loading}>
            <table className="lines">
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Customer</th>
                  <th scope="col">Date</th>
                  <th scope="col">Channel</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="end">Total</th>
                </tr>
              </thead>
              <tbody>
                {data?.rows.map((order) => (
                  <tr key={order.id}>
                    <th scope="row">
                      <Link to={`/app/orders/${order.id}`}>#{order.id}</Link>
                    </th>
                    <td>
                      {order.customer}
                      <span className="sub">{order.email}</span>
                    </td>
                    <td>{format.date(order.date)}</td>
                    <td>{order.channel}</td>
                    <td>
                      <Badge tone={STATUS_TONE[order.status]}>{order.status}</Badge>
                    </td>
                    <td className="end">{format.money(order.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && data.pages > 1 ? (
          <div className="pager">
            {/* Every page number is a real link (href-template), which NavigationProvider sends through the router. */}
            <Pagination page={data.page} count={data.pages} hrefTemplate={hrefTemplate} ariaLabel="Orders pages" />
          </div>
        ) : null}
      </Card>
    </>
  );
}
