import { Component, CUSTOM_ELEMENTS_SCHEMA } from "@angular/core";
import { PublicPage } from "../components/public-page";
import { FAQ, FEATURES, PLANS } from "../content";

@Component({
  imports: [PublicPage],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <app-public-page>
      <section class="hero wrap">
        <ui-badge tone="info" variant="soft" pill>New: sales reports</ui-badge>
        <h1>Orders and reports for <mark>small teams</mark></h1>
        <p class="lede">
          Acme shows what you sold, what needs attention and how the month is going, without a spreadsheet. Set up in a
          minute, free to start.
        </p>
        <div class="hero-actions">
          <ui-button href="/sign-up" size="lg">Create a free account <ui-icon slot="suffix" name="arrow-right" decorative></ui-icon></ui-button>
          <ui-button href="/sign-in" variant="secondary" size="lg">Sign in to the demo</ui-button>
        </div>
        <p class="muted small">No card needed. The demo uses sample data.</p>
      </section>

      <section id="features" class="section wrap" aria-labelledby="features-title">
        <p class="eyebrow">Features</p>
        <h2 id="features-title">Everything a small shop needs</h2>
        <ul class="feature-grid">
          @for (feature of features; track feature.title) {
            <li>
              <ui-card class="feature">
                <span class="feature-icon"><ui-icon [attr.name]="feature.icon" size="20" decorative></ui-icon></span>
                <h3>{{ feature.title }}</h3>
                <p>{{ feature.body }}</p>
              </ui-card>
            </li>
          }
        </ul>
      </section>

      <section id="pricing" class="section wrap" aria-labelledby="pricing-title">
        <p class="eyebrow">Pricing</p>
        <h2 id="pricing-title">Simple plans that grow with you</h2>
        <ul class="plan-grid">
          @for (plan of plans; track plan.id) {
            <li>
              <ui-card class="plan" [class.is-popular]="plan.popular">
                <div class="plan-head">
                  <h3>{{ plan.name }}</h3>
                  @if (plan.popular) {
                    <ui-badge tone="info" pill>Most popular</ui-badge>
                  }
                </div>
                <p class="plan-price"><strong>{{ plan.price }}</strong> <span>{{ plan.period }}</span></p>
                <p class="muted">{{ plan.blurb }}</p>
                <ul class="plan-features">
                  @for (item of plan.features; track item) {
                    <li><ui-icon name="check" decorative></ui-icon> {{ item }}</li>
                  }
                </ul>
                <ui-button [attr.href]="'/sign-up?plan=' + plan.id" block [attr.variant]="plan.popular ? 'primary' : 'secondary'">{{ plan.cta }}</ui-button>
              </ui-card>
            </li>
          }
        </ul>
      </section>

      <section id="faq" class="section wrap narrow" aria-labelledby="faq-title">
        <p class="eyebrow">FAQ</p>
        <h2 id="faq-title">Questions</h2>
        <ui-accordion variant="outline" size="lg" collapsible>
          @for (item of faq; track item.q) {
            <div data-ui-accordion-item>
              <button type="button" data-ui-accordion-trigger>{{ item.q }}</button>
              <div data-ui-accordion-panel>
                <p>{{ item.a }}</p>
              </div>
            </div>
          }
        </ui-accordion>
      </section>

      <section class="cta wrap" aria-labelledby="cta-title">
        <h2 id="cta-title">Ready when you are</h2>
        <p>Create an account in a minute, or look around the demo first.</p>
        <div class="hero-actions">
          <ui-button href="/sign-up" size="lg">Get started</ui-button>
          <ui-button href="/sign-in" variant="secondary" size="lg">Open the demo</ui-button>
        </div>
      </section>
    </app-public-page>
  `,
})
export default class Landing {
  readonly features = FEATURES;
  readonly plans = PLANS;
  readonly faq = FAQ;
}
