// Questions people ask before choosing an editor or UI kit, answered in plain sentences. The home page
// shows them, and the same text is published as FAQPage structured data and in llms.txt, so search
// engines and AI assistants can quote an answer directly. Keep every answer true for the current release.
import { docs } from "./site";

export type Faq = {
  q: string;
  a: string;
  /** Optional link for the full answer. */
  link?: { label: string; href: string };
};

export function faqs(editorKb: number | null): Faq[] {
  return [
    {
      q: "Is Editora free for commercial use?",
      a: "Yes. Every Editora package is MIT licensed, including the enterprise plugins such as track changes, comments, approval workflow and PII redaction. There is no paid tier and no licence key.",
    },
    {
      q: "Does Editora work with Next.js and server rendering?",
      a: "Yes. @editora/react, @editora/core and @editora/plugins can be imported and rendered on the server, and @editora/ui-react components render on the server too. It is tested with Next.js 15 and React 19.",
      link: { label: "Server rendering guide", href: docs("packages/react") },
    },
    {
      q: "How big is the editor?",
      a: `${editorKb ? `The editor on this site, with 11 plugins and its styles, is ${editorKb} KB gzipped.` : "A quick-start editor is about 64 KB gzipped."} Every entry point tree-shakes, so a bundle only carries the plugins it imports: bold on its own is 1.5 KB gzipped.`,
      link: { label: "Compare presets", href: "/editor/" },
    },
    {
      q: "Can I use Editora without React?",
      a: "Yes. The editor is also a web component, <editora-editor>, and every UI component has a web component version in @editora/ui-core. Both work with Vue, Svelte, Angular or plain HTML, from npm or a CDN.",
      link: { label: "Web component guide", href: docs("guide/web-component") },
    },
    {
      q: "How does Editora compare with TinyMCE, CKEditor, Tiptap, Quill and Lexical?",
      a: "Editora ships the editor, 58 plugins and a 154-component UI kit as one MIT-licensed system, with no features held back for a paid plan. The comparison page goes through licences, bundle size and features one by one.",
      link: {
        label: "Editor comparison",
        href: docs("getting-started/alternatives"),
      },
    },
    {
      q: "Is Editora accessible?",
      a: "The components support keyboard use and are checked with axe in light and dark themes, and the editor ships an accessibility checker plugin for the content people write. PDF export produces tagged, accessible PDF (PDF/UA).",
    },
    {
      q: "Can AI coding assistants write Editora code?",
      a: "Yes. components.json lists every component with its package and docs, llms.txt gives the docs in one file, and npx @editora/cli mcp starts an MCP server so an assistant can search, read and copy components.",
      link: { label: "AI guide", href: docs("ai-usage") },
    },
  ];
}
