<script lang="ts">
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { format, ORDER_STATUSES, STATUS_TONE } from "#lib/api/orders.ts";

  let { data } = $props();

  /** Changes the filters; any change starts again from page 1. Typing replaces the entry, so it does not fill the history. */
  function update(changes: Record<string, string>) {
    const params = new URLSearchParams(page.url.search);
    for (const [key, value] of Object.entries(changes)) {
      if (!value || value === "all") params.delete(key);
      else params.set(key, value);
    }
    if (!("page" in changes)) params.delete("page");
    goto(`?${params}`, { replace: "q" in changes, reset: false });
  }

  const valueOf = (event: Event) => (event.target as HTMLInputElement).value;
  const filtered = $derived(data.q !== "" || data.status !== "all");
  // Every page number is a real link; its `navigate` event goes through the router (see the root layout).
  const hrefTemplate = $derived.by(() => {
    const params = new URLSearchParams({ ...(data.q && { q: data.q }), ...(data.status !== "all" && { status: data.status }) });
    return `/app/orders?${params}${params.size ? "&" : ""}page={page}`;
  });
  const label = (s: string) => s[0].toUpperCase() + s.slice(1);

  // The rows on screen stay until the next search answers (marked busy meanwhile), so typing does not flash
  // placeholders. An answer that arrives after a newer search started is dropped.
  type Result = Awaited<typeof data.orders>;
  let result = $state<Result>();
  let failure = $state<Error>();
  let loading = $state(true);
  $effect(() => {
    let current = true;
    loading = true;
    data.orders.then(
      (next) => current && ((result = next), (failure = undefined), (loading = false)),
      (problem: Error) => current && ((failure = problem), (loading = false)),
    );
    return () => (current = false);
  });
</script>

<svelte:head><title>Orders · Acme</title></svelte:head>

<header class="page-head">
  <h1>Orders</h1>
  <p class="muted" aria-live="polite">
    {result ? `${result.total} ${result.total === 1 ? "order" : "orders"}${filtered ? " match" : ""}` : "Loading orders…"}
  </p>
</header>
<ui-card>
  <div role="search" class="toolbar">
    <ui-input
      type="search"
      label="Search"
      placeholder="Name, email or order number"
      value={data.q}
      debounce="250"
      clearable
      ondebounced-input={(event: Event) => update({ q: valueOf(event) })}
      onclear={() => update({ q: "" })}
    ></ui-input>
    <ui-select label="Status" value={data.status} onchange={(event: Event) => update({ status: valueOf(event) })}>
      <option value="all">All statuses</option>
      {#each ORDER_STATUSES as s (s)}
        <option value={s}>{label(s)}</option>
      {/each}
    </ui-select>
  </div>

  {#if failure}<p role="alert">The orders did not load: {failure.message}</p>{/if}

  {#if result && result.rows.length === 0}
    <ui-empty-state title="No orders match" description="Try another name or number, or show every status."></ui-empty-state>
  {:else}
    <!-- A table wider than the screen scrolls here; tabindex lets a keyboard user scroll it. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="table-scroll" role="region" aria-label="Orders" tabindex="0" aria-busy={loading}>
      <table class="lines">
        <thead>
          <tr>
            <th scope="col">Order</th>
            <th scope="col">Customer</th>
            <th scope="col">Date</th>
            <th scope="col">Channel</th>
            <th scope="col">Status</th>
            <th scope="col" class="end">Total</th>
          </tr>
        </thead>
        <tbody>
          {#each result?.rows ?? [] as order (order.id)}
            <tr>
              <th scope="row"><a href={`/app/orders/${order.id}`}>#{order.id}</a></th>
              <td>
                {order.customer}
                <span class="sub">{order.email}</span>
              </td>
              <td>{format.date(order.date)}</td>
              <td>{order.channel}</td>
              <td><ui-badge tone={STATUS_TONE[order.status]}>{order.status}</ui-badge></td>
              <td class="end">{format.money(order.total)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}

  {#if result && result.pages > 1}
    <div class="pager">
      <ui-pagination page={result.page} count={result.pages} href-template={hrefTemplate} aria-label="Orders pages"></ui-pagination>
    </div>
  {/if}
</ui-card>
