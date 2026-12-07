import { Component, CUSTOM_ELEMENTS_SCHEMA, computed, effect, inject, input, resource, signal } from "@angular/core";
import { Title } from "@angular/platform-browser";
import { RouterLink } from "@angular/router";
import { format, getOrder, setOrderStatus, STATUS_TONE, type OrderStatus } from "../../api/orders";
import { ApiError } from "../../api/store";
import { confirmDanger } from "../../lib/confirm";

@Component({
  imports: [RouterLink],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <p>
      <a routerLink="/app/orders" class="back-link"><ui-icon name="arrow-left" size="16" decorative></ui-icon> All orders</a>
    </p>
    @if (order.error(); as error) {
      <h1>Order not found</h1>
      <p class="muted">{{ error.message }}</p>
    } @else if (order.hasValue()) {
      <header class="page-head with-badge">
        <h1>Order #{{ order.value().id }}</h1>
        <ui-badge [attr.tone]="tone[order.value().status]" [attr.text]="order.value().status"></ui-badge>
      </header>
      @if (message(); as message) {
        <ui-alert [attr.tone]="message.tone" [attr.title]="message.text" dismissible (close)="message$.set(undefined)"></ui-alert>
      }
      <div class="grid-2">
        <ui-card>
          <h2 class="card-title">Details</h2>
          <dl class="details">
            <div><dt>Customer</dt><dd>{{ order.value().customer }}</dd></div>
            <div><dt>Email</dt><dd><a [href]="'mailto:' + order.value().email">{{ order.value().email }}</a></dd></div>
            <div><dt>Date</dt><dd>{{ format.date(order.value().date) }}</dd></div>
            <div><dt>Channel</dt><dd>{{ order.value().channel }}</dd></div>
            <div><dt>Total</dt><dd>{{ format.money(order.value().total) }}</dd></div>
          </dl>
        </ui-card>
        <ui-card>
          <h2 class="card-title">Change the status</h2>
          <form class="stack" (submit)="save($event)">
            <ui-select label="Status" name="status" [value]="chosen()" (change)="picked.set(valueOf($event))">
              <!-- Written out, not @for: options added after [value] is set lose it in @editora/ui-core 0.10.2. -->
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="refunded">Refunded</option>
              <option value="failed">Failed</option>
            </ui-select>
            <div class="form-actions">
              <ui-button type="submit" [attr.loading]="saving() ? '' : null" [attr.disabled]="chosen() === order.value().status ? '' : null">Save status</ui-button>
            </div>
          </form>
        </ui-card>
      </div>
    } @else {
      <ui-skeleton count="5" aria-label="Loading the order"></ui-skeleton>
    }
  `,
})
export default class Order {
  readonly id = input.required<string>();
  readonly order = resource({ params: () => this.id(), loader: ({ params }) => getOrder(params) });
  readonly picked = signal<OrderStatus | undefined>(undefined);
  readonly chosen = computed(() => this.picked() ?? (this.order.hasValue() ? this.order.value().status : undefined));
  readonly saving = signal(false);
  readonly message$ = signal<{ tone: "success" | "danger"; text: string } | undefined>(undefined);
  readonly message = this.message$.asReadonly();
  readonly tone = STATUS_TONE;
  readonly format = format;

  constructor() {
    const title = inject(Title);
    effect(() => {
      if (this.order.hasValue()) title.setTitle(`Order #${this.order.value().id} · Acme`);
      else if (this.order.error()) title.setTitle("Order not found · Acme");
    });
  }

  valueOf(event: Event): OrderStatus {
    return (event.target as HTMLSelectElement).value as OrderStatus;
  }

  async save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!this.order.hasValue()) return;
    const current = this.order.value();
    const next = this.chosen();
    if (!next || next === current.status) return;
    if (
      next === "refunded" &&
      !(await confirmDanger(
        `Refund order #${current.id}?`,
        `${format.money(current.total)} goes back to ${current.customer}. This cannot be undone.`,
        "Refund",
      ))
    )
      return;
    this.saving.set(true);
    this.message$.set(undefined);
    try {
      await setOrderStatus(current.id, next);
      this.picked.set(undefined);
      this.order.reload();
      this.message$.set({ tone: "success", text: `Order #${current.id} is now ${next}.` });
    } catch (problem) {
      this.message$.set({ tone: "danger", text: problem instanceof ApiError ? problem.message : "The status was not saved. Try again." });
    } finally {
      this.saving.set(false);
    }
  }
}
