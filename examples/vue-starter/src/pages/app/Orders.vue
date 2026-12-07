<script setup lang="ts">
// The orders list. The search, the status and the page live in the address (?q=&status=&page=), so a
// filtered list can be bookmarked or shared and the Back button undoes a filter.
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { format, listOrders, ORDER_STATUSES, STATUS_TONE, type OrderStatus } from "../../api/orders";
import { useRequest } from "../../lib/use-request";

const route = useRoute();
const router = useRouter();
const q = computed(() => (typeof route.query.q === "string" ? route.query.q : ""));
const status = computed(() => ((typeof route.query.status === "string" ? route.query.status : "all") as OrderStatus | "all"));
const page = computed(() => Number(route.query.page ?? 1) || 1);
const { data, error, loading } = useRequest(() => listOrders({ q: q.value, status: status.value, page: page.value }), [q, status, page]);

/** Changes the filters; any change starts again from page 1. Typing replaces the entry, so it does not fill the history. */
function update(changes: Record<string, string>) {
  const query: Record<string, string> = { ...(route.query as Record<string, string>) };
  for (const [key, value] of Object.entries(changes)) {
    if (!value || value === "all") delete query[key];
    else query[key] = value;
  }
  if (!("page" in changes)) delete query.page;
  router[("q" in changes ? "replace" : "push")]({ query });
}

const valueOf = (event: Event) => (event.target as HTMLInputElement).value;
const filtered = computed(() => q.value !== "" || status.value !== "all");
const summary = computed(() =>
  data.value ? `${data.value.total} ${data.value.total === 1 ? "order" : "orders"}${filtered.value ? " match" : ""}` : "Loading orders…",
);
// Every page number is a real link; its `navigate` event goes through the router (see App.vue).
const hrefTemplate = computed(() => {
  const params = new URLSearchParams({ ...(q.value && { q: q.value }), ...(status.value !== "all" && { status: status.value }) });
  return `/app/orders?${params}${params.size ? "&" : ""}page={page}`;
});
const label = (s: string) => s[0].toUpperCase() + s.slice(1);
</script>

<template>
  <header class="page-head">
    <h1>Orders</h1>
    <p class="muted" aria-live="polite">{{ summary }}</p>
  </header>
  <ui-card>
    <div role="search" class="toolbar">
      <ui-input
        type="search"
        label="Search"
        placeholder="Name, email or order number"
        :value="q"
        debounce="250"
        clearable
        @debounced-input="update({ q: valueOf($event) })"
        @clear="update({ q: '' })"
      ></ui-input>
      <ui-select label="Status" :value="status" @change="update({ status: valueOf($event) })">
        <option value="all">All statuses</option>
        <option v-for="s in ORDER_STATUSES" :key="s" :value="s">{{ label(s) }}</option>
      </ui-select>
    </div>

    <p v-if="error" role="alert">The orders did not load: {{ error.message }}</p>

    <ui-empty-state
      v-if="data && data.rows.length === 0"
      title="No orders match"
      description="Try another name or number, or show every status."
    ></ui-empty-state>
    <div v-else class="table-scroll" role="region" aria-label="Orders" tabindex="0" :aria-busy="loading">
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
          <tr v-for="order in data?.rows" :key="order.id">
            <th scope="row"><RouterLink :to="`/app/orders/${order.id}`">#{{ order.id }}</RouterLink></th>
            <td>
              {{ order.customer }}
              <span class="sub">{{ order.email }}</span>
            </td>
            <td>{{ format.date(order.date) }}</td>
            <td>{{ order.channel }}</td>
            <td><ui-badge :tone="STATUS_TONE[order.status]">{{ order.status }}</ui-badge></td>
            <td class="end">{{ format.money(order.total) }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="data && data.pages > 1" class="pager">
      <ui-pagination :page="data.page" :count="data.pages" :href-template="hrefTemplate" aria-label="Orders pages"></ui-pagination>
    </div>
  </ui-card>
</template>
