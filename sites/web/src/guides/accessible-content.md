A developer can build a page that passes every accessibility test. Then someone writes an article in the editor, and the page fails. The template was never the problem. The content was.

These are the mistakes writers make most easily in a rich text editor, how to find them, and which ones a tool should never fix on its own.

## One short text, seven problems

We wrote a small opening-hours page the way a busy person would, and ran it through [the content checker in this project](docs:content-tools/content-a11y):

```html
<p><b>Opening hours</b></p>
<p>Call us or <a href="/h">click here</a>.</p>
<p>- Monday</p>
<p>- Tuesday</p>
<h2>Prices</h2>
<h4>Parts</h4>
<p style="color:#999999">Prices exclude tax.</p>
<p><img src="/IMG_2041.jpg" alt="IMG_2041.jpg"></p>
<table>
  <tr><td>Valve</td><td>12</td></tr>
  <tr><td>Pump</td><td>80</td></tr>
</table>
```

On screen, nothing looks broken. The checker found seven problems:

| Problem | WCAG | Who notices |
| --- | --- | --- |
| "Opening hours" is bold text, not a heading | 1.3.1 | People who jump from heading to heading |
| The link says only "click here" | 2.4.4 | People who go through a list of links |
| Two typed dashes instead of a list | 1.3.1 | Screen reader users, who hear no list |
| Headings go from level 2 to level 4 | 1.3.1 | People who wonder what they missed |
| Grey text has a contrast of 2.85:1, and needs 4.5:1 | 1.4.3 | Anyone outdoors, or with weak eyesight |
| The image description is a file name | 1.1.1 | Screen reader users, who hear "IMG 2041" |
| The table has no header cells | 1.3.1 | People who move through a table cell by cell |

## Fix it in the editor, not in the article

Writers do not do this out of carelessness. They press the button that gives the look they want. So each mistake is also a hint about your toolbar.

**Headings.** If Bold is the first button and headings hide in a menu, you get bold headings. Put headings first. Offer only the levels that make sense: if the page title is an `h1`, the editor should start at `h2`.

**Lists.** Turn a typed dash and a space at the start of a line into a real list. Writers keep their habit, and the page gets the right structure.

**Colours.** A free colour picker invites light grey. Offer a small palette in which every colour has been checked against your background. On white, `#999999` reaches 2.85:1 and fails. `#767676` reaches 4.54:1 and passes, but on a light grey panel (`#f5f5f5`) it drops to 4.17:1 and fails again. Check colours against every background that they can land on.

**Images.** Ask for the description when the image is added, while the writer still knows why they chose it. Make "this image is only decoration" a choice of its own, so that an empty description is a decision and not an oversight.

**Tables.** Insert new tables with a header row already in place. Removing one takes a click, and adding one later takes knowledge.

## What a tool may fix alone

It is tempting to add a "fix everything" button. Divide the problems into three groups first.

1. **Safe to fix.** An empty heading, an empty link, a list with no items. Nothing is lost when they go.
2. **Suggest, then ask.** "Opening hours" is probably a heading, but it may be a label. Show the change and let the writer accept it.
3. **Only a person can know.** What does the image show? Is it decoration? Where does "click here" go?

The third group is where automatic fixes do harm. A tool that marks every undescribed image as decorative gives you a perfect score and hides every photo from blind readers. An early version of our own checker did exactly that when it applied all fixes together. Those fixes now need a click for each one.

## What no checker can see

Seven found does not mean seven in total. A checker cannot tell that a description is wrong, that a heading does not match its section, or that a sentence says "the green items below" to someone who cannot tell green from red. It can confirm that a video has a captions track, but not that the captions are right.

Two checks by hand find much of the rest, and take about a minute:

- **Read only the headings, in order.** Do they work as a table of contents?
- **Read only the links.** Does each one make sense without the text around it?

## Where to run the checks

Show problems while people write, next to the text they belong to. That is when a fix takes seconds. Run the same rules again before publishing, and once over your old content, which usually holds the longest list.

Do not block saving. A writer who cannot save a draft will find a way around your editor. Warn in the draft, and decide per problem whether it should stop the publish button.
