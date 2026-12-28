// Shown on the page and published as FAQPage structured data by the pre-render. Keep every answer true.
import type { Faq } from "../data/faq";
import { docs } from "../data/site";

export const reactNativeFaqs: Faq[] = [
  {
    q: "Is there a rich text editor for React Native?",
    a: "Yes. @editora/react-native has the text area and a native toolbar for iOS and Android: formatting, photos, tables, checklists, mentions, comments and tracked changes. The text itself is edited in a WebView; the bars are native.",
    link: { label: "Editor docs", href: docs("react-native/editor") },
  },
  {
    q: "How do I show HTML in React Native without a WebView?",
    a: "Install @editora/react-native-viewer and give your HTML to its EditoraContent component. It draws headings, lists, checklists, tables, pictures, links and mentions as native text and views, so the text follows the phone's font size and works with the screen reader.",
    link: { label: "Viewer docs", href: docs("react-native/viewer") },
  },
  {
    q: "Does it work with Expo Go?",
    a: "Yes. None of the packages has native code of its own, so there is nothing to build. The editor needs react-native-webview, the icons need react-native-svg, and sharing or picking files needs expo-sharing and expo-file-system.",
  },
  {
    q: "Can I make a PDF or a Word file on the phone?",
    a: "Yes. @editora/react-native-documents writes PDF, Word and Markdown files from HTML on the phone itself, without a server. It also opens Word, Markdown, HTML and text files.",
    link: { label: "Documents docs", href: docs("react-native/documents") },
  },
  {
    q: "How do I show a streaming AI answer in React Native?",
    a: "Give the text so far to the Markdown component of @editora/react-native-markdown and set streaming while more is coming. It draws native text and views, finishes half-written marks, and draws only the end again.",
    link: { label: "Markdown docs", href: docs("react-native/markdown") },
  },
  {
    q: "Can people write and send without a connection?",
    a: "Yes. @editora/react-native-drafts keeps drafts on the phone, and holds requests and uploads until there is a connection. A request may arrive twice if the connection breaks before the answer, so each one has an id that your server can check.",
    link: { label: "Drafts and offline docs", href: docs("react-native/drafts") },
  },
  {
    q: "Do drag and drop and the charts need native code?",
    a: "No native code of ours. @editora/react-native-sortable needs nothing but React Native. @editora/react-native-charts draws with react-native-svg, which is part of Expo Go.",
    link: { label: "Charts docs", href: docs("react-native/charts") },
  },
  {
    q: "How do I capture a signature in React Native without a WebView?",
    a: "Use the SignaturePad of @editora/react-native-signature. It draws with react-native-svg, stays still inside pages that scroll, and gives you a PNG, an SVG or plain data. SignatureField is the same as a field in a form.",
    link: { label: "Signature docs", href: docs("react-native/signature") },
  },
  {
    q: "Is there a data grid for React Native with thousands of rows?",
    a: "Yes. @editora/react-native-data-grid draws only the rows and columns near the screen. It sorts, filters, groups and adds up, people can edit cells like in a spreadsheet, and rows can come from your server while they scroll.",
    link: { label: "Data grid docs", href: docs("react-native/data-grid") },
  },
  {
    q: "Which AI models can the review use?",
    a: "Any model your server can call, or one that runs in Ollama. The app sends the text to your own address, so the key of your AI service stays on your server.",
    link: { label: "AI review docs", href: docs("react-native/ai-review") },
  },
  {
    q: "Is it free?",
    a: "Yes. All fifteen packages are open source under the MIT license, for commercial apps too.",
  },
];
