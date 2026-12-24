import type { StorybookConfig } from '@storybook/react-vite';
import { mergeConfig } from 'vite';
import path from 'path';

// Storybook reads `title` for the page title in the built HTML ("<title> - Storybook"), but its type leaves it
// out. Without it the title is "@storybook/cli - Storybook" until manager.ts runs.
const config: StorybookConfig & { title: string } = {
  title: 'Editora UI',
  stories: ['./stories/**/*.stories.@(js|jsx|ts|tsx)'],
  // Storybook takes favicon.svg from a static folder: this one is the Editora mark.
  // Storybook moved to Cloudflare (wrangler.jsonc). The old Netlify site's production build also adds
  // netlify-redirect/_redirects, which sends every old address to storybook.editorakit.dev; Netlify deploy
  // previews do not, so pull requests can still be checked there.
  staticDirs:
    process.env.NETLIFY === 'true' && process.env.CONTEXT === 'production'
      ? ['./brand', './netlify-redirect']
      : ['./brand'],
  docs: {
    autodocs: true,
  },
  typescript: {
    // The default docgen pass trips over a few locally-aliased source types
    // during static Storybook builds. We keep authored docs enabled and skip
    // runtime prop introspection so preview/docs builds stay reliable.
    reactDocgen: false,
  },
  addons: [
    '@storybook/addon-links',
    '@storybook/addon-essentials',
  ],
  framework: {
    name: '@storybook/react-vite',
    options: {},
  },
  core: {
    // Storybook's own "what's new" popup sat over the sidebar of a branded, public Storybook.
    disableWhatsNewNotifications: true,
  },
  async viteFinal(config) {
    return mergeConfig(config, {
      resolve: {
        alias: [
          { find: '@editora/core', replacement: path.resolve(__dirname, '../packages/core/src') },
          { find: '@editora/react', replacement: path.resolve(__dirname, '../packages/react/src') },
          { find: '@editora/markdown-editor', replacement: path.resolve(__dirname, '../packages/markdown-editor/src/index.ts') },
          { find: '@editora/plugins', replacement: path.resolve(__dirname, '../packages/plugins/src') },
          { find: '@editora/themes', replacement: path.resolve(__dirname, '../packages/themes/src') },
          { find: '@editora/toast', replacement: path.resolve(__dirname, '../packages/editora-toast/src') },
          { find: '@editora/editor', replacement: path.resolve(__dirname, '../packages/react/src') },
          { find: '@editora/icons', replacement: path.resolve(__dirname, '../packages/icons/src') },
          { find: '@editora/react-icons', replacement: path.resolve(__dirname, '../packages/react-icons/src') },
          // Resolve UI packages to local source during Storybook development.
          // Anchored regexes: a bare string alias is a prefix match, so '@editora/ui-core' would
          // also rewrite '@editora/ui-core/pin-input' into '.../index.ts/pin-input' and break the build.
          { find: /^@editora\/ui-core\/runtime$/, replacement: path.resolve(__dirname, '../packages/ui-core/src/runtime.ts') },
          // sortable is not generated under standalone/: its entry is src/sortable.ts.
          { find: /^@editora\/ui-core\/sortable$/, replacement: path.resolve(__dirname, '../packages/ui-core/src/sortable.ts') },
          { find: /^@editora\/ui-core\/(.+)$/, replacement: path.resolve(__dirname, '../packages/ui-core/src/standalone') + '/$1.ts' },
          { find: /^@editora\/ui-core$/, replacement: path.resolve(__dirname, '../packages/ui-core/src/index.ts') },
          { find: '@editora/ui-react', replacement: path.resolve(__dirname, '../packages/ui-react/src/index.tsx') },
        ],
      }
    });
  },
};

export default config;
