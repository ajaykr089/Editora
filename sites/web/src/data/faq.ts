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
      a: "Yes. @editora/react, @editora/core and @editora/plugins can be imported and rendered on the server, and @editora/ui-react components render on the server too. It is tested with Next.js 15 and 16 and React 19.",
      link: {
        label: "Next.js guide",
        href: docs("tutorials/nextjs-rich-text-editor"),
      },
    },
    {
      q: "Does Editora have comments, track changes and Word export, like TinyMCE's premium plugins?",
      a: "Yes, for free. Comments, track changes, mentions, Word import and export, PDF export, cleaning pastes from Word, an accessibility checker, math, merge tags and templates are MIT-licensed plugins and packages. A few TinyMCE premium plugins have no Editora equivalent yet, such as sortable tables and spelling autocorrect; the comparison lists them all.",
      link: {
        label: "TinyMCE premium plugins, free",
        href: docs("compare/tinymce-premium-plugins-free-alternatives"),
      },
    },
    {
      q: "How big is the editor?",
      a: `${editorKb ? `The editor on this site, with 11 plugins and its styles, is ${editorKb} KB gzipped.` : "A quick-start editor is about 64 KB gzipped."} Every entry point tree-shakes, so a bundle only carries the plugins it imports: bold on its own is 1.7 KB gzipped.`,
      link: { label: "Compare presets", href: "/editor/" },
    },
    {
      q: "Can I use Editora without React?",
      a: "Yes. The editor is also a web component, <editora-editor>, and every UI component has a web component version in @editora/ui-core. Both work with Vue, Svelte, Angular or plain HTML, from npm or a CDN.",
      link: { label: "Web component guide", href: docs("guide/web-component") },
    },
    {
      q: "How does Editora compare with TinyMCE, CKEditor, Tiptap, Quill and Lexical?",
      a: "Editora ships the editor, 60 plugins and a 156-component UI kit as one MIT-licensed system, with no features held back for a paid plan. The comparison page goes through licences, bundle size and features one by one.",
      link: {
        label: "Editor comparison",
        href: docs("getting-started/alternatives"),
      },
    },
    {
      q: "Is Editora accessible?",
      a: "The components support keyboard use and are checked with axe in light and dark themes, and the editor ships an accessibility checker plugin for the content people write. The checker finds common problems, not all of them. PDF export writes tagged PDF, which passes PDF/UA-1 when you give it a font to embed.",
    },
    {
      q: "Can AI coding assistants write Editora code?",
      a: "Yes. components.json lists every component with its package and docs, llms.txt gives the docs in one file, and npx @editora/cli mcp starts an MCP server so an assistant can search, read and copy components.",
      link: { label: "AI guide", href: docs("ai-usage") },
    },
  ];
}
