# Quick Start Guide

Get Editora Rich Text Editor up and running in 5 minutes!

## Installation

```bash
npm install @editora/react @editora/core @editora/plugins @editora/themes
```

Plugin import paths:

- `@editora/plugins`: full catalog
- `@editora/plugins/lite`: common/core subset
- `@editora/plugins/enterprise`: review, content checks, structured content and files
- `@editora/plugins/<plugin-name>`: per-plugin imports

All plugin entry paths are completely free and fully customizable.

## Basic Setup

### 1. Import Packages

```tsx
import { EditoraEditor } from '@editora/react';
import {
  BoldPlugin,
  ItalicPlugin,
  HeadingPlugin,
  ListPlugin,
  HistoryPlugin
} from '@editora/plugins';

import "@editora/themes/themes/default.css";
import "@editora/plugins/styles.css";
```

### 2. Create Component

```tsx
import { useState } from 'react';

// Create the plugins once, outside the component, so the editor is not rebuilt on every render.
const plugins = [
  BoldPlugin(),
  ItalicPlugin(),
  HeadingPlugin(),
  ListPlugin(),
  HistoryPlugin()
];

function MyEditor() {
  const [content, setContent] = useState('<p>Start writing...</p>');

  return (
    <EditoraEditor
      value={content}
      onChange={setContent}
      plugins={plugins}
      placeholder="Type something..."
    />
  );
}
```

### 3. Done! 🎉

That's it! You now have a working rich text editor.

## Next Steps

### Add More Features

```tsx
import {
  LinkPlugin,
  MediaManagerPlugin,
  TablePlugin,
  CodeSamplePlugin
} from '@editora/plugins';

const advancedPlugins = [
  ...plugins, // Previous plugins
  LinkPlugin(),
  MediaManagerPlugin({
    uploadHandler: async (file) => {
      // Send the file to your server, and return its address
      return '/path/to/uploaded/image.jpg';
    }
  }),
  TablePlugin(),
  CodeSamplePlugin()
];
```

### Enable Status Bar

```tsx
function EditorWithStatusBar() {
  return (
    <EditoraEditor
      value={content}
      onChange={setContent}
      plugins={plugins}
      statusbar={{ enabled: true }}
    />
  );
}
```

The status bar shows real-time cursor position, word count, and character count.

### Customize Theme

Import a theme and put its name on any element around the editor:

```tsx
import "@editora/themes/themes/dark.css";

function DarkEditor() {
  return (
    <div data-theme="dark">
      <EditoraEditor defaultValue="<p>Hello</p>" plugins={plugins} />
    </div>
  );
}
```

To write your own, see [@editora/themes](./packages/themes/README.md).

### Handle Form Submission

```tsx
function BlogPostForm() {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    await fetch('/api/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, content })
    });
  };

  return (
    <form onSubmit={handleSubmit}>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Post title"
      />
      <EditoraEditor
        value={content}
        onChange={setContent}
        plugins={plugins}
      />
      <button type="submit">Publish</button>
    </form>
  );
}
```

## Examples

- [Live examples](https://docs.editorakit.dev/docs/examples/live-examples)
- [React editor with comments and track changes](https://docs.editorakit.dev/docs/tutorials/react-editor-comments-track-changes)
- [The `examples` folder](./examples)

## Documentation

- [Full Documentation](./README.md)
- [@editora/react](./packages/react/README.md)
- [@editora/plugins](./packages/plugins/README.md)
- [@editora/themes](./packages/themes/README.md)

## Support

- [GitHub Issues](https://github.com/ajaykr089/Editora/issues)
- [Contributing Guide](./CONTRIBUTING.md)
