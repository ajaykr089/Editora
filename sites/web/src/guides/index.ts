// The guides at /guides/<slug>/. The text of each one is <slug>.md next to this file. Every number and result in
// them was measured with this repo's packages or in real browsers: measure again before changing one, and change
// `updated` with it. {{preset.count}} and {{preset.kb}} are filled in from the build's own measurements.
export type Guide = {
  slug: string;
  title: string;
  /** Under 50 characters, for the browser tab and search results. */
  shortTitle: string;
  description: string;
  published: string;
  updated: string;
  minutes: number;
  /** Slugs of the guides suggested at the end. */
  next: string[];
};

export const guides: Guide[] = [
  {
    slug: "paste-from-word",
    title: "What happens when someone pastes from Word",
    shortTitle: "Paste From Word Into a Web Editor, Cleanly",
    description:
      "What Word, Google Docs and Sheets really put on the clipboard, why lists and pictures break in a web editor, and how to clean and test pasted HTML.",
    published: "2027-01-02",
    updated: "2027-01-02",
    minutes: 5,
    next: ["browser-differences", "store-rich-text"],
  },
  {
    slug: "store-rich-text",
    title: "HTML, JSON or Markdown: how to store rich text",
    shortTitle: "Store Rich Text as HTML, JSON or Markdown?",
    description:
      "One document converted to Markdown, Tiptap, ProseMirror, Lexical, Slate, Portable Text and Editor.js: what each format lost, and which one to choose.",
    published: "2027-01-02",
    updated: "2027-01-02",
    minutes: 5,
    next: ["paste-from-word", "editor-bundle-size"],
  },
  {
    slug: "browser-differences",
    title: "How Chrome, Firefox and Safari edit text differently",
    shortTitle: "contenteditable in Chrome, Firefox and Safari",
    description:
      "Tested in three browser engines: a Backspace that deletes text in Firefox, different HTML from Enter, where stray spans come from, and how to test an editor.",
    published: "2027-01-02",
    updated: "2027-01-02",
    minutes: 5,
    next: ["paste-from-word", "accessible-content"],
  },
  {
    slug: "accessible-content",
    title: "Help writers make accessible content",
    shortTitle: "Accessible Content From a Rich Text Editor",
    description:
      "Seven accessibility mistakes in one short text, the WCAG rule behind each, how your editor's toolbar causes them, and which fixes need a person.",
    published: "2027-01-02",
    updated: "2027-01-02",
    minutes: 5,
    next: ["accessible-theme-colours", "store-rich-text"],
  },
  {
    slug: "editor-bundle-size",
    title: "How big is a rich text editor, really?",
    shortTitle: "Rich Text Editor Bundle Size, Measured",
    description:
      "Why size figures for the same editor differ so much, measured sizes for three plugin sets, how to measure your own app, and how to load an editor late.",
    published: "2027-01-02",
    updated: "2027-01-02",
    minutes: 5,
    next: ["store-rich-text", "browser-differences"],
  },
  {
    slug: "accessible-theme-colours",
    title: "One brand colour, light and dark: making it readable",
    shortTitle: "Accessible Brand Colours in Light and Dark",
    description:
      "Six brand colours measured against WCAG contrast limits on buttons and focus rings in light and dark mode, and how to fix the ones that fail.",
    published: "2027-01-02",
    updated: "2027-01-02",
    minutes: 5,
    next: ["accessible-content", "editor-bundle-size"],
  },
];

export const guidePath = (slug: string) => `/guides/${slug}/`;

export function guideBySlug(slug: string): Guide {
  const guide = guides.find((g) => g.slug === slug);
  if (!guide) throw new Error(`No guide called ${slug}`);
  return guide;
}

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
export const showDate = (iso: string) => dateFormat.format(new Date(iso));
