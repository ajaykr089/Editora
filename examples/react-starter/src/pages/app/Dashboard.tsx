import { Link } from "react-router";
import { Badge, Card, Chart, Skeleton } from "@editora/ui-react";
import { format, getDashboard, STATUS_TONE } from "../../api/orders";
import { useAuth } from "../../lib/auth-context";
import { usePageTitle } from "../../lib/page";
import { useRequest } from "../../lib/use-request";

export function Dashboard() {
  usePageTitle("Dashboard");
  const { user } = useAuth();
  const { data, error } = useRequest(getDashboard, []);
  return (
    <>
      <header className="page-head">
        <h1>Welcome back, {user?.name.split(" ")[0]}</h1>
        <p className="muted">How the shop is doing, from the sample data.</p>
      </header>

      {error ? <p role="alert">The dashboard did not load: {error.message}</p> : null}

      <section aria-label="Key figures" className="metrics">
        {data
          ? data.metrics.map((metric) => (
              <Card key={metric.label} size="sm">
                <p className="muted small">{metric.label}</p>
                <p className="metric-value">{metric.value}</p>
              </Card>
            ))
          : Array.from({ length: 4 }, (_, i) => (
              <Card key={i} size="sm" aria-hidden="true">
                <Skeleton count={2} />
              </Card>
            ))}
      </section>

      <div className="grid-2">
        {/* A chart draws its own card, so it is not wrapped in another. */}
        {data ? (
          <Chart
            type="area"
            title="Revenue"
            subtitle="Paid orders, last six months"
            headingLevel={2}
            data={data.months}
            valuePrefix="$"
            showLegend={false}
          />
        ) : (
          <Card>
            <Skeleton count={6} />
          </Card>
        )}
        {data ? (
          <Chart type="donut" title="Where orders come from" subtitle="Paid revenue by channel" headingLevel={2} data={data.byChannel} valuePrefix="$" />
        ) : (
          <Card>
            <Skeleton count={6} />
          </Card>
        )}
      </div>

      <Card>
        <div className="card-head">
          <h2>Recent orders</h2>
          <Link to="/app/orders">All orders</Link>
        </div>
        <div className="table-scroll" role="region" aria-label="Recent orders" tabIndex={0}>
          <table className="lines">
            <thead>
              <tr>
                <th scope="col">Order</th>
                <th scope="col">Customer</th>
                <th scope="col">Status</th>
                <th scope="col" className="end">Total</th>
              </tr>
            </thead>
            <tbody>
              {data?.recent.map((order) => (
                <tr key={order.id}>
                  <th scope="row">
                    <Link to={`/app/orders/${order.id}`}>#{order.id}</Link>
                  </th>
                  <td>
                    {order.customer}
                    <span className="sub">{format.date(order.date)}</span>
                  </td>
                  <td>
                    <Badge tone={STATUS_TONE[order.status]}>{order.status}</Badge>
                  </td>
                  <td className="end">{format.money(order.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
