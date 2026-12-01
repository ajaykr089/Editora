// The blocks on /blocks, in page order. `description` is the block file's own "block:" line.
export type BlockInfo = {
  id: string;
  title: string;
  description: string;
  live: boolean;
};

export const blocks: BlockInfo[] = [
  {
    id: "block-dashboard",
    title: "Dashboard",
    description:
      "A dashboard overview: four metric cards, a revenue chart and recent activity.",
    live: true,
  },
  {
    id: "block-orders",
    title: "Orders",
    description:
      "An orders table: search, a status filter, status badges, row actions and pagination.",
    live: true,
  },
  {
    id: "block-login",
    title: "Sign in",
    description:
      "A sign-in card: email and password, remember me, Google and GitHub, links to sign up and reset.",
    live: true,
  },
  {
    id: "block-signup",
    title: "Sign up",
    description:
      "A sign-up card: name, email and password with a strength hint, terms, and a link to sign in.",
    live: true,
  },
  {
    id: "block-settings-profile",
    title: "Profile settings",
    description:
      "A profile settings page: avatar, fields, a time zone, a preference switch and account details.",
    live: true,
  },
  {
    id: "block-team",
    title: "Team",
    description:
      "A team members page: invite by email with a role, the member list with roles, and removal.",
    live: true,
  },
  {
    id: "block-pricing",
    title: "Pricing",
    description:
      "A pricing section: three plans, a monthly/yearly switch, feature lists and a highlighted plan.",
    live: true,
  },
  {
    id: "block-checkout",
    title: "Checkout",
    description:
      "A checkout page: contact and shipping details, delivery options, and an order summary.",
    live: true,
  },
  {
    id: "block-chat",
    title: "Chat",
    description:
      "A chat: transcript that follows streamed answers, and a composer with attachments.",
    live: true,
  },
  {
    id: "block-faq",
    title: "FAQ",
    description:
      "A frequently asked questions section: an accordion of questions with a contact link.",
    live: true,
  },
  {
    id: "block-empty-state",
    title: "Empty state",
    description:
      "An empty state: a simple illustration, what is missing, and the first action to take.",
    live: true,
  },
  // A whole page with its own <main> landmark, which would nest inside this page's.
  {
    id: "block-not-found",
    title: "Not found",
    description:
      "A 404 page: what happened, a search box, and links back to safe places.",
    live: false,
  },
  {
    id: "block-app-shell",
    title: "App shell",
    description:
      "An app layout: side navigation (a drawer on small screens), header and main region, with landmarks and a skip link.",
    // It renders its own <main> landmark and skip link, which would clash with this page's.
    live: false,
  },
];

export const templates = [
  {
    name: "Larkspur",
    stack: "React 19, @editora/ui-react and the React editor",
    body: "A multi-dashboard admin: eCommerce, analytics, CRM and projects dashboards, orders, products, invoices, mail with the editor, calendar, kanban, settings and sign-in pages. Light and dark, three densities.",
    shots: [
      {
        src: "/templates/larkspur-dashboard.jpg",
        alt: "Larkspur's eCommerce dashboard: revenue, orders, average order and new customer cards, a monthly sales bar chart and a sales-by-category donut chart",
      },
      {
        src: "/templates/larkspur-dashboard-dark.jpg",
        alt: "The same Larkspur dashboard in its dark theme",
      },
      {
        src: "/templates/larkspur-mail.jpg",
        alt: "Larkspur's mail app: folders, a message list with unread markers, and an empty reading pane",
      },
    ],
    source: "examples/admin-templates/larkspur",
  },
  {
    name: "Copperline",
    stack:
      "Plain HTML with @editora/ui-core web components and <editora-editor>",
    body: "A page-per-file admin with no framework: dashboard, a server-side orders table, order detail, help centre articles, an article editor, settings and sign-in.",
    shots: [
      {
        src: "/templates/copperline-orders.jpg",
        alt: "Copperline's orders page: a filterable, paginated orders table with status badges",
      },
      {
        src: "/templates/copperline-editor.jpg",
        alt: "Copperline's article editor: title field, the Editora editor with its toolbar, and an article settings panel",
      },
    ],
    source: "examples/admin-templates/copperline",
  },
];
