---
title: Spell Check Plugin
description: Spell checking in the browser, with suggestions, a personal dictionary and support for your own dictionaries.
keywords: [editora, plugins, spell-check, dictionary]
---

# Spell Check Plugin

## What it does

- Underlines misspelled words and lists them in a panel beside the text, each with suggestions.
- Replaces one occurrence (right-click it) or all of them (from the panel), as one undo step.
- Lets people ignore a word, or add it to their own dictionary.
- Works in the browser: no text is sent anywhere.
- Never changes the document while it checks, so nothing extra ends up in your saved HTML.

It is a dictionary check. It does not check grammar, and it cannot tell that "form" should have been "from".

## The dictionary

The built-in dictionary is English, with about 92,000 words in American and British spelling. It accepts both spellings in
the same document. It is loaded when spell check is first opened (about 145 KB compressed).

Left alone: code, web and email addresses, file names, `{{ merge tags }}`, @mentions, words in capitals, words with digits,
and text marked with another `lang`. A capitalized word that is not in the dictionary is taken for a name, except at the
start of a sentence when it is one letter away from a word ("Ths report").

## Installation and Import

```ts
import { SpellCheckPlugin } from "@editora/plugins";
// or: import { SpellCheckPlugin } from "@editora/plugins/spell-check";
```

## Usage

```ts
const plugins = [SpellCheckPlugin({ words: ["Acme", "widgetry"] })];
```

With the web component:

```js
editor.setConfig({
  plugins: 'history spellCheck',
  toolbar: { items: 'undo redo | spellCheck' },
  pluginConfig: { spellCheck: { words: ['Acme', 'widgetry'] } },
});
```

## Try it

```tsx live
function SpellCheckDemo() {
  const plugins = React.useMemo(
    () => [BoldPlugin(), ItalicPlugin(), SpellCheckPlugin(), HistoryPlugin()],
    [],
  );

  return (
    <EditoraEditor
      plugins={plugins}
      defaultValue="<p>Ths sentense has a few speling mistakes for the checker to find.</p>"
    />
  );
}
```

## Command

| Action | Command | Shortcut | Toolbar |
| --- | --- | --- | --- |
| Open or close spell check | `toggleSpellCheck` | `F7` | `Spell Check` |

In the panel, `Escape` goes back to the text. With the caret in an underlined word, `Shift+F10` or the menu key opens its
suggestions.

## Options

| Option | Type | Default | What it does |
| --- | --- | --- | --- |
| `words` | `Iterable<string>` | none | Words to accept as well: product names, terms of the trade. |
| `dictionary` | list, object or function | built-in English | Another dictionary in place of the built-in one. |
| `language` | `string` | `'en'` | The language of the dictionary. Text marked with another `lang` is not checked. |
| `storageKey` | `string \| null` | `'rte-custom-dictionary'` | Where "Add to dictionary" keeps words in `localStorage`. `null` keeps them only until the page is reloaded. |
| `onAddWord` | `(word) => void` | none | Called with each word added, for example to save it on your server. |

## Another language

```ts
SpellCheckPlugin({
  language: 'de',
  // A list of correct words, the commonest first: that order decides between equally good suggestions.
  dictionary: async () => {
    const response = await fetch('/words/de.txt');
    return (await response.text()).split('\n');
  },
});
```

To use a dictionary engine such as [nspell](https://github.com/wooorm/nspell) (Hunspell dictionaries, many languages), pass
an object with `has` and `suggest`:

```ts
SpellCheckPlugin({
  language: 'fr',
  dictionary: async () => {
    const speller = await loadFrench(); // your own nspell setup
    return { has: (word) => speller.correct(word), suggest: (word) => speller.suggest(word) };
  },
});
```

## The browser's own spell checking

The `spellcheck` setting of the editor turns on the browser's checking, which is a different thing: it uses the languages set
up in each person's browser, and your page cannot read its results. While this plugin's panel is open, the browser's
underlines are switched off so that the two do not overlap.
