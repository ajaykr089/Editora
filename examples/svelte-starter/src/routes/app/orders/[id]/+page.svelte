<script lang="ts">
  import { invalidate } from "$app/navigation";
  import { format, ORDER_STATUSES, setOrderStatus, STATUS_TONE, type OrderStatus } from "#lib/api/orders.ts";
  import { ApiError } from "#lib/api/store.ts";
  import { confirmDanger } from "#lib/confirm.ts";

  let { data } = $props();
  const order = $derived(data.order);
  let picked = $state<OrderStatus>();
  const chosen = $derived(picked ?? order.status);
  let saving = $state(false);
  let message = $state<{ tone: "success" | "danger"; text: string }>();

  async function save(event: SubmitEvent) {
    event.preventDefault();
    const current = order;
    const next = chosen;
    if (next === current.status) return;
    if (
      next === "refunded" &&
      !(await confirmDanger(
        `Refund order #${current.id}?`,
        `${format.money(current.total)} goes back to ${current.customer}. This cannot be undone.`,
        "Refund",
      ))
    )
      return;
    saving = true;
    message = undefined;
    try {
      await setOrderStatus(current.id, next);
      picked = undefined;
      await invalidate("app:order");
      message = { tone: "success", text: `Order #${current.id} is now ${next}.` };
    } catch (problem) {
      message = { tone: "danger", text: problem instanceof ApiError ? problem.message : "The status was not saved. Try again." };
    } finally {
      saving = false;
    }
  }
  const label = (s: string) => s[0].toUpperCase() + s.slice(1);
</script>

<svelte:head><title>Order #{order.id} · Acme</title></svelte:head>

<p>
  <a href="/app/orders" class="back-link"><ui-icon name="arrow-left" size="16" decorative></ui-icon> All orders</a>
</p>
<header class="page-head with-badge">
  <h1>Order #{order.id}</h1>
  <ui-badge tone={STATUS_TONE[order.status]}>{order.status}</ui-badge>
</header>
{#if message}
  <ui-alert tone={message.tone} title={message.text} dismissible onclose={() => (message = undefined)}></ui-alert>
{/if}
<div class="grid-2">
  <ui-card>
    <h2 class="card-title">Details</h2>
    <dl class="details">
      <div><dt>Customer</dt><dd>{order.customer}</dd></div>
      <div><dt>Email</dt><dd><a href={`mailto:${order.email}`}>{order.email}</a></dd></div>
      <div><dt>Date</dt><dd>{format.date(order.date)}</dd></div>
      <div><dt>Channel</dt><dd>{order.channel}</dd></div>
      <div><dt>Total</dt><dd>{format.money(order.total)}</dd></div>
    </dl>
  </ui-card>
  <ui-card>
    <h2 class="card-title">Change the status</h2>
    <form class="stack" onsubmit={save}>
      <ui-select label="Status" name="status" value={chosen} onchange={(event: Event) => (picked = (event.target as HTMLSelectElement).value as OrderStatus)}>
        {#each ORDER_STATUSES as s (s)}
          <option value={s}>{label(s)}</option>
        {/each}
      </ui-select>
      <div class="form-actions">
        <ui-button type="submit" loading={saving || undefined} disabled={chosen === order.status || undefined}>Save status</ui-button>
      </div>
    </form>
  </ui-card>
</div>
