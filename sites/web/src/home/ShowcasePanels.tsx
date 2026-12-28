import {
  DashboardBlock,
  type DashboardActivity,
} from "../blocks/blocks/block-dashboard";
import { LoginBlock } from "../blocks/blocks/block-login";
import { OrdersBlock } from "../blocks/blocks/block-orders";
import { SettingsProfileBlock } from "../blocks/blocks/block-settings-profile";
import type { ShowcaseId } from "./showcase-data";

// Enough rows for the activity card to end level with the chart beside it.
const activity: DashboardActivity[] = [
  { title: "Invoice #1042", detail: "Acme Corp, $1,200", status: "paid" },
  { title: "Invoice #1043", detail: "Globex, $860", status: "pending" },
  { title: "Invoice #1044", detail: "Initech, $430", status: "failed" },
  { title: "Invoice #1045", detail: "Umbrella, $2,150", status: "paid" },
  { title: "Invoice #1046", detail: "Hooli, $990", status: "paid" },
  {
    title: "Invoice #1047",
    detail: "Stark Industries, $640",
    status: "pending",
  },
];

// Copied with `npx @editora/cli add block-dashboard block-orders block-login block-settings-profile --copy`,
// unchanged, so `npx @editora/cli diff` stays clean. Loaded only when the showcase scrolls near.
export default function ShowcasePanel({ id }: { id: ShowcaseId }) {
  switch (id) {
    case "dashboard":
      return <DashboardBlock activity={activity} />;
    case "orders":
      return <OrdersBlock />;
    case "login":
      return (
        <LoginBlock onSubmit={() => undefined} onProvider={() => undefined} />
      );
    case "settings":
      return <SettingsProfileBlock onSave={() => undefined} />;
  }
}
