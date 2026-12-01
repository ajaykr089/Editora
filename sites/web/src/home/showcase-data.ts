export type ShowcaseId = "dashboard" | "orders" | "login" | "settings";

export const showcaseTabs: {
  id: ShowcaseId;
  label: string;
  block: string;
  uses: string;
}[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    block: "block-dashboard",
    uses: "Card, Chart, Badge, ItemGroup",
  },
  {
    id: "orders",
    label: "Orders",
    block: "block-orders",
    uses: "Input, NativeSelect, Badge, Button",
  },
  {
    id: "login",
    label: "Sign in",
    block: "block-login",
    uses: "Card, Input, Checkbox, Separator",
  },
  {
    id: "settings",
    label: "Settings",
    block: "block-settings-profile",
    uses: "Avatar, DataList, Switch, Textarea",
  },
];

export type Accent = {
  id: string;
  label: string;
  primary: string;
  hover: string;
  onPrimary: string;
  /** The accent as text (outline and ghost buttons, the selected tab), readable in both themes. */
  text?: string;
};

// The swatches set @editora/ui-core's own theme variables on the frame, the same ones a theme writes.
export const accents: Accent[] = [
  {
    id: "highlighter",
    label: "Highlighter",
    primary: "#ffd84d",
    hover: "#ffcb1f",
    onPrimary: "#241c00",
  },
  // Ink follows the page theme, so it stays visible on a dark surface.
  {
    id: "ink",
    label: "Ink",
    primary: "var(--ink)",
    hover: "var(--ink-2)",
    onPrimary: "var(--paper)",
    text: "var(--ink)",
  },
  {
    id: "blue",
    label: "Blue",
    primary: "#2f5bea",
    hover: "#2549c4",
    onPrimary: "#ffffff",
    text: "var(--link)",
  },
  {
    id: "green",
    label: "Green",
    primary: "#1d7f55",
    hover: "#176946",
    onPrimary: "#ffffff",
    text: "var(--insert)",
  },
];

export const radii = [
  { id: "sharp", label: "Sharp", value: "2px" },
  { id: "soft", label: "Soft", value: "10px" },
  { id: "round", label: "Round", value: "18px" },
];
