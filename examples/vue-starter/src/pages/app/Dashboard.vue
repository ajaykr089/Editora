<script setup lang="ts">
import { computed } from "vue";
import { format, getDashboard, STATUS_TONE } from "../../api/orders";
import { auth } from "../../lib/auth";
import { useRequest } from "../../lib/use-request";

const { data, error } = useRequest(getDashboard);
const firstName = computed(() => auth.user?.name.split(" ")[0] ?? "");
</script>

<template>
  <header class="page-head">
    <h1>Welcome back, {{ firstName }}</h1>
    <p class="muted">How the shop is doing, from the sample data.</p>
  </header>

  <p v-if="error" role="alert">The dashboard did not load: {{ error.message }}</p>

  <section aria-label="Key figures" class="metrics">
    <template v-if="data">
      <ui-card v-for="metric in data.metrics" :key="metric.label" size="sm">
        <p class="muted small">{{ metric.label }}</p>
        <p class="metric-value">{{ metric.value }}</p>
      </ui-card>
    </template>
    <template v-else>
      <ui-card v-for="i in 4" :key="i" size="sm" aria-hidden="true"><ui-skeleton count="2"></ui-skeleton></ui-card>
    </template>
  </section>

  <!-- A chart draws its own card, so it goes straight into the grid. Its data goes in as JSON, like every list attribute. -->
  <div class="grid-2">
    <ui-chart
      v-if="data"
      type="area"
      title="Revenue"
      subtitle="Paid orders, last six months"
      heading-level="2"
      :data="JSON.stringify(data.months)"
      value-prefix="$"
      :show-legend="false"
    ></ui-chart>
    <ui-card v-else><ui-skeleton count="6"></ui-skeleton></ui-card>
    <ui-chart
      v-if="data"
      type="donut"
      title="Where orders come from"
      subtitle="Paid revenue by channel"
      heading-level="2"
      :data="JSON.stringify(data.byChannel)"
      value-prefix="$"
    ></ui-chart>
    <ui-card v-else><ui-skeleton count="6"></ui-skeleton></ui-card>
  </div>

  <ui-card>
    <div class="card-head">
      <h2>Recent orders</h2>
      <RouterLink to="/app/orders">All orders</RouterLink>
    </div>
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
          <tr v-for="order in data?.recent" :key="order.id">
            <th scope="row"><RouterLink :to="`/app/orders/${order.id}`">#{{ order.id }}</RouterLink></th>
            <td>
              {{ order.customer }}
              <span class="sub">{{ format.date(order.date) }}</span>
            </td>
            <td><ui-badge :tone="STATUS_TONE[order.status]">{{ order.status }}</ui-badge></td>
            <td class="end">{{ format.money(order.total) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </ui-card>
</template>
