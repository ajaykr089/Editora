---
"@editora/core": patch
---

`<editora-editor>` now builds each plugin with its `pluginConfig` entry as the plugin's options. Before, the web component created every built-in plugin with no options and only stored the entry on the instance, which only ten plugins (collaboration, citations, smart paste and a few more) read. So `pluginConfig: { mentions: { items } }`, the example in the docs, still showed the demo people John Doe and Sarah Lee; comments were signed "User" whatever `currentUser` said; and the settings of merge tags, track changes, find & replace, slash commands, format painter, markdown shortcuts, the image manager and the others were ignored. When `setConfig()` changes a plugin's entry, that plugin is built again with the new options; an entry with the same values keeps the existing instance.
