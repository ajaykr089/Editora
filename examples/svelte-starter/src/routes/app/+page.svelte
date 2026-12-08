<script lang="ts">
  import { format, STATUS_TONE } from "#lib/api/orders.ts";
  import { auth } from "#lib/auth.svelte.ts";

  let { data } = $props();
  const firstName = $derived(auth.user?.name.split(" ")[0] ?? "");
</script>

<svelte:head><title>Dashboard · Acme</title></svelte:head>

<header class="page-head">
  <h1>Welcome back, {firstName}</h1>
  <p class="muted">How the shop is doing, from the sample data.</p>
</header>

{#await data.dashboard}
  <section aria-label="Key figures" class="metrics">
    {#each [1, 2, 3, 4] as i (i)}
      <ui-card size="sm" aria-hidden="true"><ui-skeleton count="2"></ui-skeleton></ui-card>
    {/each}
  </section>
  <div class="grid-2">
    <ui-card><ui-skeleton count="6"></ui-skeleton></ui-card>
    <ui-card><ui-skeleton count="6"></ui-skeleton></ui-card>
  </div>
{:then dashboard}
  <section aria-label="Key figures" class="metrics">
    {#each dashboard.metrics as metric (metric.label)}
      <ui-card size="sm">
        <p class="muted small">{metric.label}</p>
        <p class="metric-value">{metric.value}</p>
      </ui-card>
    {/each}
  </section>

  <!-- A chart draws its own card, so it goes straight into the grid. Its data goes in as JSON, like every list attribute. -->
  <div class="grid-2">
    <ui-chart
      type="area"
      title="Revenue"
      subtitle="Paid orders, last six months"
      heading-level="2"
      data={JSON.stringify(dashboard.months)}
      value-prefix="$"
      show-legend="false"
    ></ui-chart>
    <ui-chart
      type="donut"
      title="Where orders come from"
      subtitle="Paid revenue by channel"
      heading-level="2"
      data={JSON.stringify(dashboard.byChannel)}
      value-prefix="$"
    ></ui-chart>
  </div>

  <ui-card>
    <div class="card-head">
      <h2>Recent orders</h2>
      <a href="/app/orders">All orders</a>
    </div>
    <!-- A table wider than the screen scrolls here; tabindex lets a keyboard user scroll it. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="table-scroll" role="region" aria-label="Recent orders" tabindex="0">
      <table class="lines">
        <thead>
          <tr>
            <th scope="col">Order</th>
            <th scope="col">Customer</th>
            <th scope="col">Status</th>
            <th scope="col" class="end">Total</th>
          </tr>
        </thead>
        <tbody>
          {#each dashboard.recent as order (order.id)}
            <tr>
              <th scope="row"><a href={`/app/orders/${order.id}`}>#{order.id}</a></th>
              <td>
                {order.customer}
                <span class="sub">{format.date(order.date)}</span>
              </td>
              <td><ui-badge tone={STATUS_TONE[order.status]}>{order.status}</ui-badge></td>
              <td class="end">{format.money(order.total)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </ui-card>
{:catch problem}
  <p role="alert">The dashboard did not load: {problem.message}</p>
{/await}
