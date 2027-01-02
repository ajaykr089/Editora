Someone writes a report in Word, copies it, and pastes it into your web editor. The text looks right for a second. Then the list turns out not to be a list, the font is wrong, and the saved HTML is ten times longer than the text.

This guide shows what is really on the clipboard, what a cleaner has to repair, and what you can test yourself.

## What Word puts on the clipboard

A copy from Word holds the same content several times: as plain text, as HTML and as RTF. A browser's paste uses the HTML. Here is one bullet point from a Word copy, shortened:

```html
<p class=MsoListParagraphCxSpFirst
   style='text-indent:-.25in;mso-list:l0 level1 lfo1'>
  <![if !supportLists]>
  <span style='font-family:Symbol'>
    <span style='mso-list:Ignore'>·
      <span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;&nbsp; </span>
    </span>
  </span>
  <![endif]>
  Turn off the water<o:p></o:p>
</p>
```

There is no `<ul>` and no `<li>`. Word writes a list as ordinary paragraphs. The bullet is a typed character in the Symbol font, followed by spaces to line the text up. Only the `mso-list` style says that this paragraph is in list 0, at level 1.

If you strip unknown tags and styles, which is what many sanitisers do, you remove the one piece of information that says it was a list. You keep a paragraph that starts with a dot and four spaces. A screen reader no longer announces a list, and pressing Enter does not add a bullet.

## Clean first, sanitise second

That gives the first rule: **read the structure before you remove the styles**. In order:

1. Read the `<style>` block. Word describes each list level there, including whether it is a bullet or a number.
2. Turn runs of `mso-list` paragraphs into nested lists, using the level number for the depth.
3. Drop the `mso-list:Ignore` spans, which hold the typed bullet.
4. Turn styles that carry meaning into elements: bold into `<strong>`, strike-through into `<s>`.
5. Only now remove the remaining styles, classes, comments and Word's own tags.
6. Run an allow-list sanitiser over the result. The clipboard is untrusted input like any other.

We ran a heading line and two bullets like the one above through [the paste cleaner in this project](docs:content-tools/paste-cleaner). 1,098 characters went in and this came out:

```html
<p><strong>Before you start</strong></p>
<ul><li>Turn off the water</li><li>Drain the boiler</li></ul>
```

## Every source has its own trick

Word gets the blame, but each program needs its own repair.

- **Google Docs** wraps the whole copy in `<b style="font-weight:normal">`. Keep the tag and lose the style, and your whole document turns bold. It can also send links through a `google.com/url` address, which should be unwrapped to the real one.
- **Word for the web** does not use `mso-list`. It writes every list item as a list of its own, with the level in an `aria-level` attribute. A list with many bullets arrives as many lists, which must be merged.
- **Spreadsheets** give you a table whose header row is usually only bold text, so nothing marks it as a header.
- **Code editors** copy coloured spans, one for each word, inside `<div>` lines. You want one code block.

These are the sizes of our test samples before and after cleaning, in characters of HTML. Apart from the TextEdit sample, which was made with macOS's own converter, we wrote the samples by hand to follow each program's format, so read them as an illustration and not as a survey.

| Source | Before | After |
| --- | --- | --- |
| Word, desktop | 7,278 | 537 |
| Word for the web | 3,963 | 115 |
| Google Docs | 8,113 | 451 |
| Google Sheets | 3,257 | 434 |
| Apple TextEdit | 2,735 | 365 |
| VS Code | 1,110 | 147 |

## Pictures need the RTF

Paste a Word document with a photo in it and you often get a broken image. The HTML points to a file on the writer's own computer, such as `file:///C:/Users/.../image001.png`, and a web page may not read that.

The picture itself is in the RTF version of the same copy, as hexadecimal data. To keep it, read `text/rtf` from the clipboard as well, take the pictures out in order, and match them to the `<img>` tags. Then upload them. Do not leave them in the document as `data:` addresses, because one phone photo can add several megabytes to every save.

## Test your own editor in five minutes

Make one Word document with a nested list, a numbered list that starts at 4, a heading, a table with a merged cell, a link and a photo. Paste it into your editor, then check the saved HTML, not the screen:

- Are the lists `<ul>` and `<ol>`, with the inner list inside an `<li>`?
- Does the numbered list still start at 4?
- Is the heading an `<h2>` or `<h3>`, and not a large bold paragraph?
- Search for `mso-`, `<o:p>` and `file://`. None should be left.
- Press undo once. The whole paste should go, in one step.

Do it in Chrome, Firefox and Safari. They do not hand over exactly the same HTML, and a fix made for one can miss another.

## When plain text is the better answer

For a comment box or a chat message, paste as plain text and stop there. Cleaning is worth the work when people bring in finished documents and expect their structure to survive.
