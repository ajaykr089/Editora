import { useNavigate } from "react-router";
import { Badge, Button, Card, Icon } from "@editora/ui-react";
import { PublicPage } from "../components/Site";
import { PricingBlock, type PricingPlan } from "../components/editora/blocks/block-pricing";
import { FaqBlock } from "../components/editora/blocks/block-faq";
import { usePageTitle } from "../lib/page";

const FEATURES = [
  { icon: "chart-line", title: "Reports that read themselves", body: "Revenue, orders and where they came from, on one page that updates as you sell." },
  { icon: "inbox", title: "Orders in one list", body: "Search by name, number or email, filter by status, and open any order to update it." },
  { icon: "file-text", title: "A blog built in", body: "Write posts with a real rich text editor, keep drafts, and publish when they are ready." },
  { icon: "users", title: "Made for small teams", body: "Everyone signs in with their own account and sees the same numbers." },
  { icon: "lock", title: "Careful with data", body: "Passwords are hashed, and everything people type is cleaned before it is shown." },
  { icon: "sparkles", title: "Light and dark", body: "Follows the system setting, or pick one with the toggle at the top." },
];

const PLANS: PricingPlan[] = [
  { id: "free", name: "Starter", description: "For trying it out.", monthly: 0, yearly: 0, features: ["Up to 100 orders a month", "Dashboard and reports", "One user"], cta: "Start free" },
  { id: "team", name: "Team", description: "For a shop that is growing.", monthly: 29, yearly: 290, features: ["Unlimited orders", "Five users", "The blog", "Email support"], highlighted: true, cta: "Start a free trial" },
  { id: "scale", name: "Scale", description: "For several shops.", monthly: 99, yearly: 990, features: ["Everything in Team", "Unlimited users", "Priority support"], cta: "Talk to us" },
];

const FAQ = [
  { question: "Is there a free plan?", answer: "Yes. Starter is free for up to 100 orders a month, with no card needed." },
  { question: "Can I bring my existing orders?", answer: "Yes. Import a CSV from your shop, or connect it, and your history is in place in a few minutes." },
  { question: "Who can see my data?", answer: "Only the people you invite. You can remove someone at any time from the settings." },
  { question: "Can I cancel at any time?", answer: "Yes. Change plans or cancel from the settings; there is no contract." },
];

export function Landing() {
  usePageTitle("Orders and reports for small teams");
  const navigate = useNavigate();
  return (
    <PublicPage>
      <section className="hero wrap">
        <Badge tone="info" variant="soft" pill>New: sales reports</Badge>
        <h1>
          Orders and reports for <mark>small teams</mark>
        </h1>
        <p className="lede">
          Acme shows what you sold, what needs attention and how the month is going, without a spreadsheet. Set up in a
          minute, free to start.
        </p>
        <div className="hero-actions">
          <Button href="/sign-up" size="lg">
            Create a free account <Icon slot="suffix" name="arrow-right" decorative />
          </Button>
          <Button href="/sign-in" variant="secondary" size="lg">Sign in to the demo</Button>
        </div>
        <p className="muted small">No card needed. The demo uses sample data.</p>
      </section>

      <section id="features" className="section wrap" aria-labelledby="features-title">
        <p className="eyebrow">Features</p>
        <h2 id="features-title">Everything a small shop needs</h2>
        <ul className="feature-grid">
          {FEATURES.map((feature) => (
            <li key={feature.title}>
              <Card className="feature">
                <span className="feature-icon">
                  <Icon name={feature.icon} size={20} decorative />
                </span>
                <h3>{feature.title}</h3>
                <p>{feature.body}</p>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      <div id="pricing" className="wrap">
        <PricingBlock plans={PLANS} onChoose={(plan) => navigate(`/sign-up?plan=${plan.id}`)} />
      </div>

      <div id="faq" className="wrap">
        <FaqBlock title="Questions" items={FAQ} contactHref="mailto:hello@example.com" />
      </div>

      <section className="cta wrap" aria-labelledby="cta-title">
        <h2 id="cta-title">Ready when you are</h2>
        <p>Create an account in a minute, or look around the demo first.</p>
        <div className="hero-actions">
          <Button href="/sign-up" size="lg">Get started</Button>
          <Button href="/sign-in" variant="secondary" size="lg">Open the demo</Button>
        </div>
      </section>
    </PublicPage>
  );
}
