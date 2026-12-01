import * as React from "react";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Calendar,
  Checkbox,
  Kbd,
  Meter,
  Pagination,
  Progress,
  Rating,
  Skeleton,
  Slider,
  Spinner,
  Switch,
  Tabs,
  TagsInput,
  Toggle,
  ToggleGroup,
  Tooltip,
} from "@editora/ui-react";
import { previews as previewNames } from "./preview-names";

// Live examples for the gallery, loaded as one chunk when the section comes near the viewport.
// Each is the smallest real use of the component, written from its docs page.

function ButtonPreview() {
  return (
    <div className="pv-row">
      <Button variant="primary">Publish</Button>
      <Button variant="outline">Preview</Button>
      <Button variant="ghost">Cancel</Button>
    </div>
  );
}

function BadgePreview() {
  return (
    <div className="pv-row">
      <Badge tone="success">Paid</Badge>
      <Badge tone="warning">Pending</Badge>
      <Badge tone="danger">Failed</Badge>
      <Badge>Draft</Badge>
    </div>
  );
}

function SwitchPreview() {
  return (
    <div className="pv-stack">
      <Switch aria-label="Email notifications" checked>
        Email notifications
      </Switch>
      <Switch aria-label="Weekly digest">Weekly digest</Switch>
    </div>
  );
}

function CheckboxPreview() {
  return (
    <div className="pv-stack">
      <Checkbox name="pv-terms" defaultChecked>
        I accept the terms
      </Checkbox>
      <Checkbox name="pv-news">Subscribe to the newsletter</Checkbox>
    </div>
  );
}

function SliderPreview() {
  return <Slider min={0} max={100} value={40} showValue label="Volume" />;
}

function AvatarPreview() {
  return (
    <div className="pv-row">
      <Avatar initials="AL" />
      <Avatar initials="GH" />
      <Avatar initials="KJ" />
    </div>
  );
}

function ProgressPreview() {
  return (
    <div className="pv-stack">
      <Progress value={64} max={100} aria-label="Upload progress" />
      <Meter
        value={84}
        min={0}
        max={100}
        low={30}
        high={70}
        optimum={90}
        aria-label="Score"
      />
    </div>
  );
}

function RatingPreview() {
  return <Rating value={4} max={5} aria-label="Rating, 4 out of 5" />;
}

function TabsPreview() {
  return (
    <Tabs selected={0} variant="soft">
      <Tabs.Tab value="overview">Overview</Tabs.Tab>
      <Tabs.Panel>Revenue is up 12% this month.</Tabs.Panel>
      <Tabs.Tab value="activity">Activity</Tabs.Tab>
      <Tabs.Panel>Three invoices were paid today.</Tabs.Panel>
    </Tabs>
  );
}

function PaginationPreview() {
  return <Pagination page={2} count={3} />;
}

function SpinnerPreview() {
  return (
    <div className="pv-row">
      <Spinner label="Loading" />
      <Spinner size="lg" tone="brand" label="Loading invoices" />
    </div>
  );
}

function AlertPreview() {
  return (
    // `description`, not text children: ui-alert only renders its body slot for element children.
    <Alert
      tone="info"
      variant="surface"
      title="Draft saved"
      description="Your changes are saved on this device."
    />
  );
}

function ToggleGroupPreview() {
  const [value, setValue] = React.useState("left");
  return (
    <ToggleGroup
      value={value}
      variant="soft"
      aria-label="Text alignment"
      onValueChange={(detail) => {
        if (typeof detail.value === "string") setValue(detail.value);
      }}
    >
      <ToggleGroup.Item value="left">Left</ToggleGroup.Item>
      <ToggleGroup.Item value="center">Center</ToggleGroup.Item>
      <ToggleGroup.Item value="right">Right</ToggleGroup.Item>
    </ToggleGroup>
  );
}

function TogglePreview() {
  return (
    <div className="pv-row">
      <Toggle pressed aria-label="Bold">
        Bold
      </Toggle>
      <Toggle aria-label="Italic">Italic</Toggle>
    </div>
  );
}

function TagsInputPreview() {
  return (
    <TagsInput label="Topics" placeholder="Add a topic" maxTags={6} addOnBlur />
  );
}

function CalendarPreview() {
  return (
    <Calendar
      year={2026}
      month={12}
      selection="single"
      value="2026-12-15"
      events={[{ date: "2026-12-15", title: "Launch", tone: "info" }]}
      showToday
    />
  );
}

function KbdPreview() {
  return (
    <div className="pv-stack">
      <span className="pv-line">
        Save <Kbd keys={["Cmd", "S"]} />
      </span>
      <span className="pv-line">
        Search <Kbd keys={["Cmd", "K"]} />
      </span>
    </div>
  );
}

function TooltipPreview() {
  return (
    <Tooltip text="Copies the install command" placement="top">
      <Button variant="outline">Hover or focus me</Button>
    </Tooltip>
  );
}

function SkeletonPreview() {
  return (
    <div className="pv-stack">
      <Skeleton style={{ width: "70%", height: 14 }} />
      <Skeleton style={{ width: "90%", height: 14 }} />
      <Skeleton style={{ width: "50%", height: 14 }} />
    </div>
  );
}

export const previews: Record<
  (typeof previewNames)[number],
  React.ComponentType
> = {
  Button: ButtonPreview,
  Badge: BadgePreview,
  Switch: SwitchPreview,
  Checkbox: CheckboxPreview,
  Slider: SliderPreview,
  Avatar: AvatarPreview,
  Progress: ProgressPreview,
  Rating: RatingPreview,
  Tabs: TabsPreview,
  Pagination: PaginationPreview,
  Spinner: SpinnerPreview,
  Alert: AlertPreview,
  ToggleGroup: ToggleGroupPreview,
  Toggle: TogglePreview,
  TagsInput: TagsInputPreview,
  Calendar: CalendarPreview,
  Kbd: KbdPreview,
  Tooltip: TooltipPreview,
  Skeleton: SkeletonPreview,
};

export default function Preview({ name }: { name: string }) {
  const Component = previews[name as (typeof previewNames)[number]];
  return Component ? <Component /> : null;
}
