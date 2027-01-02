Every rich text editor on the web starts from the same browser feature: an element with `contenteditable`. Type, press Enter, press Backspace, and the browser changes the HTML for you.

The browsers do not agree on how. Most differences are untidy. One of them deletes your users' text.

We ran the tests below in January 2027 with Playwright, on plain `contenteditable` elements with no editor and no scripts: Chromium 145, Firefox 146 and WebKit 26, the engine behind Safari. You can repeat each one in a minute.

## Backspace that deletes a sentence

Put the caret at the very start of the paragraph, before "The", and press Backspace once:

```html
<h2>Service</h2>
<p>The <b>bold</b> end</p>
```

You expect the paragraph to join the heading. This is what was left:

| Browser | Result |
| --- | --- |
| Chromium 145 | `<h2>ServiceThe <b>bold</b> end</h2>` |
| WebKit 26 | `<h2>ServiceThe <b>bold</b> end</h2>` |
| Firefox 146 | `<h2>ServiceThe </h2>` |

In Firefox, "bold end" is gone. One key press removed text that was nowhere near the caret.

It happens when two things are true: the blocks have different tags, and the line that moves contains an element such as bold or a link. A paragraph joined to a list item does the same. With a link in the sentence "See the plan today", Firefox kept only "See ". Two paragraphs join correctly, and so does a line of plain text. That is why the problem is easy to miss: the simplest test you would write passes.

The same join happens when someone selects across both blocks and types, cuts or pastes, so fixing only the Backspace key is not enough.

## What a fix looks like

An editor has to make this join itself. In outline:

1. Listen for `beforeinput`, which fires before the browser changes anything. Its `getTargetRanges()` says what is about to be deleted.
2. If the range starts in one kind of block and ends in another, call `preventDefault()`.
3. Delete the range, move the rest of the line into the first block yourself, and remove the empty block.
4. Put the caret at the join, and record the change as one undo step.

There are traps on the way. Table cells must not be joined to text outside the table. A mention, or anything else marked `contenteditable="false"`, has to move as one piece. And if your editor tracks changes, that code must see the key press first, because there the text should be marked as deleted and not removed.

Our own version is open source, in [firefoxJoin.ts](https://github.com/ajaykr089/Editora/blob/main/packages/core/src/utils/firefoxJoin.ts). It handles only the joins Firefox gets wrong and leaves all others to the browser.

## Enter makes different HTML

In an empty editable `<div>`, type "a", press Enter and type "b":

| Browser | Result |
| --- | --- |
| Chromium and WebKit | `a<div>b</div>` |
| Firefox | `<div>a</div><div>b</div>` |

In the first version, the first line has no element around it. Code that says "go through each block" skips it, and a style for blocks does not reach it.

The cure is to never start empty. Give the editor `<p><br></p>` as its first content, and put that back whenever someone deletes everything.

## Joining can add styles

Join a paragraph that has a 20 pixel font size to one that is red. Chromium and WebKit keep the look of the moved text by writing a new element around it:

```html
<p style="color:red">Service<span style="font-size: 20px;">The end</span></p>
```

Firefox drops the size, and the text takes the look of its new paragraph. Neither is wrong, but after months of editing, the first kind leaves documents full of `<span>` elements that nobody asked for. If you have wondered where they come from, this is one source.

## How to test an editor

These differences are why "it works in Chrome" says little about an editor. When you choose one or build one:

- **Use formatted text in every test.** Plain text hides the worst problem on this page.
- **Mix the block types**: a paragraph under a heading, under a list, under a quote.
- **Read the HTML, not the screen.** Lost text is easy to overlook in a long document, and extra elements cannot be seen at all.
- **Run the same test in all three engines.** Playwright installs them with one command, and real key presses matter: a script that changes the page directly never reaches the browser's own editing code.

Here is the whole first test:

```js
import { firefox } from "playwright";

const browser = await firefox.launch();
const page = await browser.newPage();
await page.setContent(
  `<div contenteditable><h2>Service</h2><p>The <b>bold</b> end</p></div>`,
);
await page.evaluate(() => {
  document.querySelector("div").focus();
  getSelection().collapse(document.querySelector("p").firstChild, 0);
});
await page.keyboard.press("Backspace");
console.log(await page.innerHTML("div"));
await browser.close();
```

Browsers change, so run it on your own version before you rely on our table.
