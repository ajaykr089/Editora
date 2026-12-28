// The hero document. The pre-rendered preview and the live editor show the same content, so the
// switch from one to the other does not move anything.
export const HERO_DOC_HTML = `<h2>Release notes, December</h2>
<p><strong>Find and replace</strong> now searches tables and captions, with match case, whole words and regular expressions.</p>
<p>Markdown shortcuts work as you type:</p>
<ul><li><code>## </code> starts a heading</li><li><code>- </code> starts a list</li><li><code>**bold**</code> becomes <strong>bold</strong></li></ul>
<blockquote>Comments, track changes and Word export are plugins too, and free like the rest.</blockquote>`;

/** Typed into the preview once on load, then kept in the live editor. */
export const HERO_TYPED_LINE =
  "Select a word and press ⌘B or Ctrl+B, or start a new line with ## and a space.";

export const heroEditorHtml = () =>
  `${HERO_DOC_HTML}\n<p>${HERO_TYPED_LINE.replace(/</g, "&lt;")}</p>`;
