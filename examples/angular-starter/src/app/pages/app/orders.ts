// The orders list. The search, the status and the page live in the address (?q=&status=&page=), so a
// filtered list can be bookmarked or shared and the Back button undoes a filter.
import { Component, CUSTOM_ELEMENTS_SCHEMA, computed, inject, input, resource } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { format, listOrders, STATUS_TONE, type OrderStatus } from "../../api/orders";

@Component({
  imports: [RouterLink],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <header class="page-head">
      <h1>Orders</h1>
      <p class="muted" aria-live="polite">{{ summary() }}</p>
    </header>
    <ui-card>
      <div role="search" class="toolbar">
        <ui-input type="search" label="Search" placeholder="Name, email or order number" [value]="query()" debounce="250" clearable
          (debounced-input)="update({ q: valueOf($event) })" (clear)="update({ q: '' })"></ui-input>
        <ui-select label="Status" [value]="statusValue()" (change)="update({ status: valueOf($event) })">
          <option value="all">All statuses</option>
          <!-- Written out, not @for: options added after [value] is set lose it in @editora/ui-core 0.10.2. -->
          <option value="paid">Paid</option>
          <option value="pending">Pending</option>
          <option value="refunded">Refunded</option>
          <option value="failed">Failed</option>
        </ui-select>
      </div>

      @if (orders.error(); as error) {
        <p role="alert">The orders did not load: {{ error.message }}</p>
      }

      @if (orders.hasValue() && orders.value().rows.length === 0) {
        <ui-empty-state title="No orders match" description="Try another name or number, or show every status."></ui-empty-state>
      } @else {
        <div class="table-scroll" role="region" aria-label="Orders" tabindex="0" [attr.aria-busy]="orders.isLoading()">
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
              @if (orders.hasValue()) {
                @for (order of orders.value().rows; track order.id) {
                  <tr>
                    <th scope="row"><a [routerLink]="['/app/orders', order.id]">#{{ order.id }}</a></th>
                    <td>{{ order.customer }}<span class="sub">{{ order.email }}</span></td>
                    <td>{{ format.date(order.date) }}</td>
                    <td>{{ order.channel }}</td>
                    <td><ui-badge [attr.tone]="tone[order.status]" [attr.text]="order.status"></ui-badge></td>
                    <td class="end">{{ format.money(order.total) }}</td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
      }

      @if (orders.hasValue() && orders.value().pages > 1) {
        <!-- Every page number is a real link; its navigate event goes through the router (see app.ts). -->
        <div class="pager">
          <ui-pagination [attr.page]="orders.value().page" [attr.count]="orders.value().pages" [attr.href-template]="hrefTemplate()" aria-label="Orders pages"></ui-pagination>
        </div>
      }
    </ui-card>
  `,
})
export default class Orders {
  // The address's query, as inputs (withComponentInputBinding).
  readonly q = input<string>();
  readonly status = input<string>();
  readonly page = input<string>();
  readonly query = computed(() => this.q() ?? "");
  readonly statusValue = computed(() => (this.status() ?? "all") as OrderStatus | "all");
  readonly pageNumber = computed(() => Number(this.page() ?? 1) || 1);
  readonly orders = resource({
    params: () => ({ q: this.query(), status: this.statusValue(), page: this.pageNumber() }),
    loader: ({ params }) => listOrders(params),
  });
  readonly filtered = computed(() => this.query() !== "" || this.statusValue() !== "all");
  readonly summary = computed(() => {
    if (!this.orders.hasValue()) return "Loading orders…";
    const { total } = this.orders.value();
    return `${total} ${total === 1 ? "order" : "orders"}${this.filtered() ? " match" : ""}`;
  });
  readonly hrefTemplate = computed(() => {
    const params = new URLSearchParams({
      ...(this.query() && { q: this.query() }),
      ...(this.statusValue() !== "all" && { status: this.statusValue() }),
    });
    return `/app/orders?${params}${params.size ? "&" : ""}page={page}`;
  });
  readonly tone = STATUS_TONE;
  readonly format = format;
  readonly #router = inject(Router);

  valueOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  /** Changes the filters; any change starts again from page 1. Typing replaces the entry, so it does not fill the history. */
  update(changes: Record<string, string>): void {
    const queryParams: Record<string, string | null> = { page: null };
    for (const [key, value] of Object.entries(changes)) queryParams[key] = !value || value === "all" ? null : value;
    void this.#router.navigate([], { queryParams, queryParamsHandling: "merge", replaceUrl: "q" in changes });
  }
}
