You have a brand colour, and it has to work on buttons, links and focus rings, in light mode and in dark mode. Often one colour cannot do all of that. This guide shows why, with numbers, and what to do about it.

## The two limits

WCAG, the accessibility standard, compares the brightness of two colours and gives a ratio from 1:1 (the same) to 21:1 (black on white). At level AA:

- Ordinary text needs at least **4.5:1** against its background. Large text needs 3:1.
- Icons, input borders and focus rings need at least **3:1** against what is next to them.

A brand colour meets both limits. On a button, text sits on top of it. As a focus ring, it sits on the page.

## Six brand colours, measured

We ran six common colours through [the theme builder](/themes/). The last two columns use its light and dark surfaces, `#fcfcfc` and `#111111`.

| Brand colour | White text on it | Ring on light | Ring on dark |
| --- | --- | --- | --- |
| Navy `#1e3a8a` | 10.36 | 10.10 | 1.82, fails |
| Violet `#7c3aed` | 5.70 | 5.55 | 3.31 |
| Blue `#2563eb` | 5.17 | 5.04 | 3.65 |
| Green `#16a34a` | 3.30, fails | 3.21 | 5.73 |
| Orange `#f97316` | 2.80, fails | 2.73, fails | 6.74 |
| Yellow `#ffc53d` | 1.58, fails | 1.54, fails | 11.96 |

Only violet and blue pass everywhere, and in dark mode both are close to the limit. The colours that shine in dark mode are the ones that fail in light mode.

## Put dark text on bright buttons

White text on a green or orange button is so common that it looks correct. At 3.30:1 and 2.80:1, it is not.

You do not have to change the brand colour. Change the text. With almost black text (`#111827`), green reaches 5.38:1, orange 6.33:1 and yellow 11.24:1.

So never fix the button text to white in your styles. Make it a variable, and work it out from the button's colour:

```css
.button {
  background: var(--accent);
  color: var(--on-accent); /* white or near-black, whichever has more contrast */
}
```

## Use a second shade for rings and links

Yellow on a white page fails however you use it, because a focus ring has no text that could be changed. Here you do need another shade.

Keep the hue and make it darker until it passes. For our yellow, the builder suggests `#b38a2b`. Orange needs only a small step, from `#f97316` to `#ea6c15`. Most people will not see the difference, and the ring now reaches 3:1.

Navy has the opposite problem. On a dark page it almost disappears, so dark mode needs a lighter version. The builder uses `#4b61a1`, which reaches 3.17:1 on the dark surface and still carries white text at 5.96:1.

Links in running text need more: 4.5:1, because they are text. Underline them too. Colour alone does not help someone who cannot see the difference between it and the text around it.

## Dark mode is not light mode turned over

Three habits save trouble:

- **Do not use pure black and white.** Our dark surface is `#111111`. White text on pure black has the highest possible contrast, and many people find that it glares in long texts.
- **Show height with lighter surfaces.** A shadow can hardly be seen on a dark page. Make a dialog slightly lighter than the page behind it.
- **Check the grey text again.** Muted text that is comfortable in one mode is often the first thing to fail in the other.

## Name colours by their job

If a stylesheet says `blue-600` in two hundred places, dark mode means two hundred decisions. If it says `accent`, `on-accent`, `surface`, `text`, `muted` and `border`, it means six.

```css
:root {
  --surface: #fcfcfc;
  --accent: #16a34a;
  --on-accent: #111827;
}
[data-theme="dark"] {
  --surface: #111111;
}
```

In this example the green works in both modes, so dark mode changes only the surface. That is the reward for checking first: you override what fails and nothing else.

## Check pairs, not colours

A colour is not accessible or inaccessible by itself. Only a pair is. List the pairs that your interface really uses (text on surface, muted text on surface, button text on accent, ring on surface, and the status colours), and check that list in both modes each time a colour changes.

The [theme builder](/themes/) checks such a list while you move the sliders and offers a fix for what fails. It is free, and its output is plain CSS that you can use without our components. A spreadsheet with a contrast formula does the job as well. What matters is that the list exists.

A ratio is a minimum, and not a promise of comfort. When a pair passes by a hair, look at it on a real phone, outside, before you call it finished.
