// The landing page's words, apart from its markup.
export const FEATURES = [
  { icon: "chart-line", title: "Reports that read themselves", body: "Revenue, orders and where they came from, on one page that updates as you sell." },
  { icon: "inbox", title: "Orders in one list", body: "Search by name, number or email, filter by status, and open any order to update it." },
  { icon: "file-text", title: "A blog built in", body: "Write posts with a real rich text editor, keep drafts, and publish when they are ready." },
  { icon: "users", title: "Made for small teams", body: "Everyone signs in with their own account and sees the same numbers." },
  { icon: "lock", title: "Careful with data", body: "Passwords are hashed, and everything people type is cleaned before it is shown." },
  { icon: "sparkles", title: "Light and dark", body: "Follows the system setting, or pick one with the toggle at the top." },
];

export const PLANS = [
  { id: "starter", name: "Starter", price: "$0", period: "forever", blurb: "For trying it out.", features: ["Up to 100 orders a month", "Dashboard and reports", "One user"], cta: "Start free" },
  { id: "team", name: "Team", price: "$29", period: "per month", blurb: "For a shop that is growing.", features: ["Unlimited orders", "Five users", "The blog", "Email support"], cta: "Start a free trial", popular: true },
  { id: "scale", name: "Scale", price: "$99", period: "per month", blurb: "For several shops.", features: ["Everything in Team", "Unlimited users", "Priority support"], cta: "Talk to us" },
];

export const FAQ = [
  { q: "Is there a free plan?", a: "Yes. Starter is free for up to 100 orders a month, with no card needed." },
  { q: "Can I bring my existing orders?", a: "Yes. Import a CSV from your shop, or connect it, and your history is in place in a few minutes." },
  { q: "Who can see my data?", a: "Only the people you invite. You can remove someone at any time from the settings." },
  { q: "Can I cancel at any time?", a: "Yes. Change plans or cancel from the settings; there is no contract." },
];
