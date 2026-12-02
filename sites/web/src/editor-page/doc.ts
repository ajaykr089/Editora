// The playground document. It is kept in the page while presets switch, so edits carry over.
import { docs } from "../data/site";

export const PLAYGROUND_HTML = `<h2>Launch checklist</h2>
<p>This is a real <strong>Editora</strong> editor. Switch the preset above and the toolbar changes; your edits stay.</p>
<ul><li>Format text with the toolbar, or type <code>**bold**</code> and <code>## </code> as markdown</li><li>Press ⌘F or Ctrl+F to find and replace</li><li>Undo with ⌘Z or Ctrl+Z</li></ul>
<blockquote><p>Every preset tree-shakes: a bundle only carries the plugins it imports.</p></blockquote>
<table><thead><tr><th>Preset</th><th>Plugins</th></tr></thead><tbody><tr><td>Essentials</td><td>11</td></tr><tr><td>Lite</td><td>29</td></tr></tbody></table>
<p>Visit the <a href="${docs("packages/plugins")}">plugin catalogue</a> for the full list.</p>`;
