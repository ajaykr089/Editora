import { AppShellBlock } from "../blocks/blocks/block-app-shell";
import * as React from "react";
import { ChatBlock, type ChatMessage } from "../blocks/blocks/block-chat";
import { CheckoutBlock } from "../blocks/blocks/block-checkout";
import { DashboardBlock } from "../blocks/blocks/block-dashboard";
import { EmptyStateBlock } from "../blocks/blocks/block-empty-state";
import { FaqBlock } from "../blocks/blocks/block-faq";
import { LoginBlock } from "../blocks/blocks/block-login";
import { NotFoundBlock } from "../blocks/blocks/block-not-found";
import { OrdersBlock } from "../blocks/blocks/block-orders";
import { PricingBlock } from "../blocks/blocks/block-pricing";
import { SettingsProfileBlock } from "../blocks/blocks/block-settings-profile";
import { SignupBlock } from "../blocks/blocks/block-signup";
import { TeamBlock } from "../blocks/blocks/block-team";

const SAMPLE_CHAT: ChatMessage[] = [
  {
    id: "1",
    role: "user",
    text: "Can the editor export to PDF?",
    time: "09:41",
  },
  {
    id: "2",
    role: "assistant",
    text: "Yes. @editora/pdf turns the document into a tagged, accessible PDF with real text, so it can be searched and read aloud.",
    time: "09:41",
  },
];

// The chat block takes its messages from the app. Here a sent message gets a fixed reply: there is no
// model behind this page.
function ChatDemo() {
  const [messages, setMessages] = React.useState(SAMPLE_CHAT);
  return (
    <ChatBlock
      messages={messages}
      height={420}
      onSend={(text) =>
        setMessages((m) => [
          ...m,
          { id: String(m.length + 1), role: "user", text },
          {
            id: String(m.length + 2),
            role: "assistant",
            text: "This demo has no AI behind it. In your app, onSend passes the message to your model.",
          },
        ])
      }
    />
  );
}

// The other blocks ship with sample data, which is what the page shows.
const render: Record<string, () => JSX.Element> = {
  "block-app-shell": () => <AppShellBlock />,
  "block-chat": () => <ChatDemo />,
  "block-checkout": () => <CheckoutBlock />,
  "block-dashboard": () => <DashboardBlock />,
  "block-empty-state": () => <EmptyStateBlock />,
  "block-faq": () => <FaqBlock />,
  "block-login": () => <LoginBlock />,
  "block-not-found": () => <NotFoundBlock />,
  "block-orders": () => <OrdersBlock />,
  "block-pricing": () => <PricingBlock />,
  "block-settings-profile": () => <SettingsProfileBlock />,
  "block-signup": () => <SignupBlock />,
  "block-team": () => <TeamBlock />,
};

export default function BlockRender({ id }: { id: string }) {
  const Block = render[id];
  return Block ? <Block /> : null;
}
