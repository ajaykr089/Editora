import { useState } from "react";
import { Link, useParams } from "react-router";
import { Alert, Badge, Button, Card, Icon, Select, Skeleton, useAlertDialog } from "@editora/ui-react";
import { format, getOrder, ORDER_STATUSES, setOrderStatus, STATUS_TONE, type OrderStatus } from "../../api/orders";
import { ApiError } from "../../api/store";
import { usePageTitle } from "../../lib/page";
import { useRequest } from "../../lib/use-request";

export function OrderPage() {
  const { id = "" } = useParams();
  const { data: order, error, reload } = useRequest(() => getOrder(id), [id]);
  usePageTitle(order ? `Order #${order.id}` : error ? "Order not found" : "Order");
  const dialogs = useAlertDialog();
  const [status, setStatus] = useState<OrderStatus>();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string }>();

  if (error) {
    return (
      <>
        <BackLink />
        <h1>Order not found</h1>
        <p className="muted">{error.message}</p>
      </>
    );
  }
  if (!order) {
    return (
      <>
        <BackLink />
        <Skeleton count={5} aria-label="Loading the order" />
      </>
    );
  }

  const chosen = status ?? order.status;
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (chosen === order.status) return;
    if (chosen === "refunded") {
      const answer = await dialogs.confirm({
        title: `Refund order #${order.id}?`,
        description: `${format.money(order.total)} goes back to ${order.customer}. This cannot be undone.`,
        confirmText: "Refund",
        cancelText: "Keep it",
        tone: "danger",
      });
      if (!answer.action || answer.action !== "confirm") return;
    }
    setSaving(true);
    setMessage(undefined);
    try {
      await setOrderStatus(order.id, chosen);
      setStatus(undefined);
      reload();
      setMessage({ tone: "success", text: `Order #${order.id} is now ${chosen}.` });
    } catch (problem) {
      setMessage({ tone: "danger", text: problem instanceof ApiError ? problem.message : "The status was not saved. Try again." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <BackLink />
      <header className="page-head with-badge">
        <h1>Order #{order.id}</h1>
        <Badge tone={STATUS_TONE[order.status]}>{order.status}</Badge>
      </header>
      {message ? <Alert tone={message.tone} title={message.text} dismissible onClose={() => setMessage(undefined)} /> : null}
      <div className="grid-2">
        <Card>
          <h2 className="card-title">Details</h2>
          <dl className="details">
            <div>
              <dt>Customer</dt>
              <dd>{order.customer}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>
                <a href={`mailto:${order.email}`}>{order.email}</a>
              </dd>
            </div>
            <div>
              <dt>Date</dt>
              <dd>{format.date(order.date)}</dd>
            </div>
            <div>
              <dt>Channel</dt>
              <dd>{order.channel}</dd>
            </div>
            <div>
              <dt>Total</dt>
              <dd>{format.money(order.total)}</dd>
            </div>
          </dl>
        </Card>
        <Card>
          <h2 className="card-title">Change the status</h2>
          <form className="stack" onSubmit={save}>
            <Select label="Status" name="status" value={chosen} onValueChange={(value: string) => setStatus(value as OrderStatus)}>
              {ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s[0].toUpperCase() + s.slice(1)}
                </option>
              ))}
            </Select>
            <div className="form-actions">
              <Button type="submit" loading={saving} disabled={chosen === order.status}>
                Save status
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </>
  );
}

function BackLink() {
  return (
    <p>
      <Link to="/app/orders" className="back-link">
        <Icon name="arrow-left" size={16} decorative /> All orders
      </Link>
    </p>
  );
}
