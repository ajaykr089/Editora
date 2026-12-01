import * as React from "react";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  Checkbox,
  Input,
  NativeSelect,
  Progress,
  Switch,
  Tabs,
} from "@editora/ui-react";

/** A small settings screen made of real ui-react components; it wears whatever theme its container has. */
export default function ThemePreview({ mode }: { mode: "light" | "dark" }) {
  const id = (name: string) => `tbp-${mode}-${name}`;
  return (
    <div className="tbp">
      <div className="tbp-head">
        <div className="tbp-who">
          <Avatar initials="AL" />
          <div>
            <p className="tbp-title">Ada Lovelace</p>
            <p className="tbp-muted">ada@example.com</p>
          </div>
        </div>
        <Badge tone="success">Active</Badge>
      </div>

      <Tabs selected={0} variant="soft">
        <Tabs.Tab value="profile">Profile</Tabs.Tab>
        <Tabs.Panel>
          <Card>
            <div className="tbp-form">
              <label className="tbp-field" htmlFor={id("name")}>
                <span>Display name</span>
                <Input id={id("name")} value="Ada" />
              </label>
              <label className="tbp-field" htmlFor={id("zone")}>
                <span>Time zone</span>
                <NativeSelect>
                  <select id={id("zone")} defaultValue="utc">
                    <option value="utc">UTC</option>
                    <option value="ist">India (UTC+5:30)</option>
                  </select>
                </NativeSelect>
              </label>
              <Switch aria-label="Email me about mentions" checked>
                Email me about mentions
              </Switch>
              <Checkbox defaultChecked>Show my profile to the team</Checkbox>
            </div>
          </Card>
        </Tabs.Panel>
        <Tabs.Tab value="usage">Usage</Tabs.Tab>
        <Tabs.Panel>
          <Card>
            <Progress value={72} max={100} aria-label="Storage used" />
          </Card>
        </Tabs.Panel>
      </Tabs>

      <div className="tbp-badges">
        <Badge tone="info">Info</Badge>
        <Badge tone="warning">Pending</Badge>
        <Badge tone="danger">Failed</Badge>
        <Badge>Draft</Badge>
      </div>

      <Alert
        tone="info"
        variant="surface"
        title="Changes saved"
        description="Your profile updates are live."
      />

      <div className="tbp-actions">
        <Button variant="primary">Save changes</Button>
        <Button variant="outline">Preview</Button>
        <Button variant="ghost">Cancel</Button>
      </div>
    </div>
  );
}
