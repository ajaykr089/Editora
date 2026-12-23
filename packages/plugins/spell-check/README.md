# @editora/spell-check

[![Version](https://img.shields.io/npm/v/@editora/spell-check)](https://www.npmjs.com/package/@editora/spell-check)
[![License](https://img.shields.io/npm/l/@editora/spell-check)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/spell-check)](https://bundlephobia.com/package/@editora/spell-check)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/


Spell checker for the Editora rich text editor.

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

## Installation

```bash
npm install @editora/spell-check
```

It is also part of `@editora/plugins`.

## Usage

```ts
import { SpellCheckPlugin } from '@editora/spell-check';

const plugins = [SpellCheckPlugin({ words: ['Acme', 'widgetry'] })];
```

With the web component:

```js
editor.setConfig({
  plugins: 'history spellCheck',
  toolbar: { items: 'undo redo | spellCheck' },
  pluginConfig: { spellCheck: { words: ['Acme', 'widgetry'] } },
});
```

Open it from the toolbar, with `F7`, or with the command `toggleSpellCheck`.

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

## Keyboard

`F7` opens and closes spell check. `Tab` and `Enter` work through the panel, and `Escape` in it goes back to the text. With the
caret in an underlined word, `Shift+F10` or the menu key opens its suggestions; the arrow keys move through them.

## Browser support

The underlines use the CSS Custom Highlight API, with drawn lines in browsers that lack it (Firefox before 140).

## License

MIT. The word list is derived from SCOWL (the `en_US` Hunspell dictionary); its notices are in `DICTIONARY-LICENSE`, and have
to stay with copies of it.
