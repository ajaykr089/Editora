// Shown on the page and published as FAQPage structured data by the pre-render. Keep every answer true.
import type { Faq } from "../data/faq";
import { docs } from "../data/site";

export const markdownFaqs: Faq[] = [
  {
    q: "Is this a WYSIWYG Markdown editor?",
    a: "Yes. Choose Rich text to edit the formatted document directly, without seeing any Markdown marks. Choose Source to write Markdown yourself with a live preview beside it. Both edit the same document. Use Source for documents with footnotes or math, because Rich text turns those into plain text.",
  },
  {
    q: "Is the Markdown editor free?",
    a: "Yes. The online editor is free and needs no account. The React component behind it is open source under the MIT license, so you can use it in commercial projects too.",
  },
  {
    q: "Where are my documents saved?",
    a: "In your own browser, on this device. They are not uploaded. Clearing this site's data in your browser deletes them, so download the .md file of anything you want to keep.",
  },
  {
    q: "Can I convert Markdown to PDF or HTML?",
    a: "Yes. Open or paste your Markdown, then use More formats. Web page downloads one HTML file with its styles included, and Print or save as PDF opens your browser's print dialog, where you can choose PDF.",
  },
  {
    q: "Does it support GitHub Markdown and LaTeX math?",
    a: "Yes. The preview shows GitHub-flavored Markdown, including tables, task lists, footnotes and fenced code, and LaTeX math between dollar signs. Mermaid diagrams are not drawn; they stay as code.",
  },
  {
    q: "How do I add a Markdown editor to a React app?",
    a: "Install @editora/markdown-editor and render its MarkdownEditor component with a value and an onChange handler. The value is the Markdown text itself.",
    link: {
      label: "React Markdown editor docs",
      href: docs("packages/markdown-editor"),
    },
  },
];
