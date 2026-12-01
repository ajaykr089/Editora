import { DashboardBlock } from "../blocks/blocks/block-dashboard";
import { LoginBlock } from "../blocks/blocks/block-login";
import { OrdersBlock } from "../blocks/blocks/block-orders";
import { SettingsProfileBlock } from "../blocks/blocks/block-settings-profile";
import type { ShowcaseId } from "./showcase-data";

// Copied with `npx @editora/cli add block-dashboard block-orders block-login block-settings-profile --copy`,
// unchanged, so `npx @editora/cli diff` stays clean. Loaded only when the showcase scrolls near.
export default function ShowcasePanel({ id }: { id: ShowcaseId }) {
  switch (id) {
    case "dashboard":
      return <DashboardBlock />;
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
