import { defineConfig } from 'vite';
import { resolve } from 'path';
import { nodeEsmCopies } from '../../scripts/vite-plugin-node-esm.mjs';

const pluginEntryNames = [
  'a11y-checker',
  'anchor',
  'approval-workflow',
  'background-color',
  'blockquote',
  'blocks-library',
  'bold',
  'capitalization',
  'citations',
  'conditional-content',
  'checklist',
  'clear-formatting',
  'code',
  'code-sample',
  'collaboration',
  'comments',
  'content-rules',
  'data-binding',
  'doc-schema',
  'translation-workflow',
  'direction',
  'document-manager',
  'embed-iframe',
  'emojis',
  'font-family',
  'font-size',
  'format-painter',
  'find-replace',
  'footnote',
  'fullscreen',
  'heading',
  'history',
  'indent',
  'italic',
  'line-height',
  'link',
  'link-checker',
  'list',
  'markdown-shortcuts',
  'math',
  'media-manager',
  'mentions',
  'merge-tag',
  'page-break',
  'pii-redaction',
  'preview',
  'print',
  'smart-paste',
  'slash-commands',
  'special-characters',
  'spell-check',
  'strikethrough',
  'table',
  'toc',
  'track-changes',
  'version-diff',
  'template',
  'text-alignment',
  'text-color',
  'underline',
] as const;

const pluginEntries = Object.fromEntries(
  pluginEntryNames.map((name) => [name, resolve(__dirname, `${name}/src/index.ts`)]),
);

export default defineConfig({
  resolve: {
    alias: {
      // lib0's browser build reads the global `crypto` on load, which Node 16/18 lack: see the shim.
      'lib0/webcrypto': resolve(__dirname, 'src/shims/lib0-webcrypto.js'),
    },
  },
  plugins: [nodeEsmCopies()],
  build: {
    lib: {
      entry: {
        index: resolve(__dirname, 'src/index.ts'),
        lite: resolve(__dirname, 'src/lite.ts'),
        enterprise: resolve(__dirname, 'src/enterprise.ts'),
        'shared-config': resolve(__dirname, 'src/shared-config.ts'),
        ...pluginEntries,
      },
      formats: ['es', 'cjs'],
      fileName: (format, entryName) => `${entryName}.${format === 'es' ? 'esm' : 'cjs'}.js`
    },
    rollupOptions: {
      external: ['react', 'react-dom', 'react/jsx-runtime', '@editora/core', '@editora/toast', '@editora/light-code-editor', 'prismjs', 'prismjs/themes/prism.css'],
      output: {
        exports: 'named',
        interop: 'auto',
        esModule: true,
      },
    }
  }
});
