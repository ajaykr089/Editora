import { Component, CUSTOM_ELEMENTS_SCHEMA, inject, resource } from "@angular/core";
import { RouterLink } from "@angular/router";
import { format, getDashboard, STATUS_TONE } from "../../api/orders";
import { Auth } from "../../lib/auth";

@Component({
  imports: [RouterLink],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <header class="page-head">
      <h1>Welcome back, {{ auth.firstName() }}</h1>
      <p class="muted">How the shop is doing, from the sample data.</p>
    </header>

    @if (data.error(); as error) {
      <p role="alert">The dashboard did not load: {{ error.message }}</p>
    }

    <section aria-label="Key figures" class="metrics">
      @if (data.hasValue()) {
        @for (metric of data.value().metrics; track metric.label) {
          <ui-card size="sm">
            <p class="muted small">{{ metric.label }}</p>
            <p class="metric-value">{{ metric.value }}</p>
          </ui-card>
        }
      } @else {
        @for (i of [1, 2, 3, 4]; track i) {
          <ui-card size="sm" aria-hidden="true"><ui-skeleton count="2"></ui-skeleton></ui-card>
        }
      }
    </section>

    <!-- A chart draws its own card, so it goes straight into the grid. Its data goes in as JSON. -->
    <div class="grid-2">
      @if (data.hasValue()) {
        <ui-chart type="area" title="Revenue" subtitle="Paid orders, last six months" heading-level="2"
          [attr.data]="json(data.value().months)" value-prefix="$" show-legend="false"></ui-chart>
        <ui-chart type="donut" title="Where orders come from" subtitle="Paid revenue by channel" heading-level="2"
          [attr.data]="json(data.value().byChannel)" value-prefix="$"></ui-chart>
      } @else {
        <ui-card><ui-skeleton count="6"></ui-skeleton></ui-card>
        <ui-card><ui-skeleton count="6"></ui-skeleton></ui-card>
      }
    </div>

    <ui-card>
      <div class="card-head">
        <h2>Recent orders</h2>
        <a routerLink="/app/orders">All orders</a>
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
            @if (data.hasValue()) {
              @for (order of data.value().recent; track order.id) {
                <tr>
                  <th scope="row"><a [routerLink]="['/app/orders', order.id]">#{{ order.id }}</a></th>
                  <td>{{ order.customer }}<span class="sub">{{ format.date(order.date) }}</span></td>
                  <td><ui-badge [attr.tone]="tone[order.status]" [attr.text]="order.status"></ui-badge></td>
                  <td class="end">{{ format.money(order.total) }}</td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
    </ui-card>
  `,
})
export default class Dashboard {
  readonly auth = inject(Auth);
  readonly data = resource({ loader: () => getDashboard() });
  readonly format = format;
  readonly tone = STATUS_TONE;
  readonly json = JSON.stringify;
}
