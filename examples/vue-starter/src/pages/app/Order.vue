<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";
import { format, getOrder, ORDER_STATUSES, setOrderStatus, STATUS_TONE, type OrderStatus } from "../../api/orders";
import { ApiError } from "../../api/store";
import { confirmDanger } from "../../lib/confirm";
import { setTitle, useRequest } from "../../lib/use-request";

const props = defineProps<{ id: string }>();
const { data: order, error, reload } = useRequest(() => getOrder(props.id), [() => props.id]);
const picked = ref<OrderStatus>();
const chosen = computed(() => picked.value ?? order.value?.status);
const saving = ref(false);
const message = ref<{ tone: "success" | "danger"; text: string }>();
watchEffect(() => setTitle(order.value ? `Order #${order.value.id}` : error.value ? "Order not found" : "Order"));

async function save() {
  const current = order.value;
  const next = chosen.value;
  if (!current || !next || next === current.status) return;
  if (
    next === "refunded" &&
    !(await confirmDanger(
      `Refund order #${current.id}?`,
      `${format.money(current.total)} goes back to ${current.customer}. This cannot be undone.`,
      "Refund",
    ))
  )
    return;
  saving.value = true;
  message.value = undefined;
  try {
    await setOrderStatus(current.id, next);
    picked.value = undefined;
    await reload();
    message.value = { tone: "success", text: `Order #${current.id} is now ${next}.` };
  } catch (problem) {
    message.value = { tone: "danger", text: problem instanceof ApiError ? problem.message : "The status was not saved. Try again." };
  } finally {
    saving.value = false;
  }
}
const label = (s: string) => s[0].toUpperCase() + s.slice(1);
</script>

<template>
  <p>
    <RouterLink to="/app/orders" class="back-link"><ui-icon name="arrow-left" size="16" decorative></ui-icon> All orders</RouterLink>
  </p>
  <template v-if="error">
    <h1>Order not found</h1>
    <p class="muted">{{ error.message }}</p>
  </template>
  <ui-skeleton v-else-if="!order" count="5" aria-label="Loading the order"></ui-skeleton>
  <template v-else>
    <header class="page-head with-badge">
      <h1>Order #{{ order.id }}</h1>
      <ui-badge :tone="STATUS_TONE[order.status]">{{ order.status }}</ui-badge>
    </header>
    <ui-alert v-if="message" :tone="message.tone" :title="message.text" dismissible @close="message = undefined"></ui-alert>
    <div class="grid-2">
      <ui-card>
        <h2 class="card-title">Details</h2>
        <dl class="details">
          <div><dt>Customer</dt><dd>{{ order.customer }}</dd></div>
          <div><dt>Email</dt><dd><a :href="`mailto:${order.email}`">{{ order.email }}</a></dd></div>
          <div><dt>Date</dt><dd>{{ format.date(order.date) }}</dd></div>
          <div><dt>Channel</dt><dd>{{ order.channel }}</dd></div>
          <div><dt>Total</dt><dd>{{ format.money(order.total) }}</dd></div>
        </dl>
      </ui-card>
      <ui-card>
        <h2 class="card-title">Change the status</h2>
        <form class="stack" @submit.prevent="save">
          <ui-select label="Status" name="status" :value="chosen" @change="picked = ($event.target as HTMLSelectElement).value as OrderStatus">
            <option v-for="s in ORDER_STATUSES" :key="s" :value="s">{{ label(s) }}</option>
          </ui-select>
          <div class="form-actions">
            <ui-button type="submit" :loading="saving || undefined" :disabled="chosen === order.status || undefined">Save status</ui-button>
          </div>
        </form>
      </ui-card>
    </div>
  </template>
</template>
