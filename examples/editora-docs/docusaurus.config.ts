import { execFileSync } from "node:child_process";
import { themes as prismThemes } from "prism-react-renderer";
import type { Config } from "@docusaurus/types";
import type * as Preset from "@docusaurus/preset-classic";
import { CANONICAL_PATHS } from "./src/seo/docSeo";
import liveCssPlugin from "./src/live/liveCssPlugin";
import addWithCli from "./src/remark/addWithCli";

// The stock Prism themes have token colours under 4.5:1 on the site's code background
// (github on #f4f4f5, dracula comments on #1c1c1e). Swap those for darker or lighter shades of the same hue.
type PrismTheme = typeof prismThemes.github;
const recolor = (theme: PrismTheme, map: Record<string, string>): PrismTheme => ({
  ...theme,
  styles: theme.styles.map((entry) => {
    const color = entry.style.color;
    return color && map[color] ? { ...entry, style: { ...entry.style, color: map[color] } } : entry;
  }),
});
const codeLight = recolor(prismThemes.github, {
  "#999988": "#6a6a5c",
  "#e3116c": "#b0084f",
  "#36acaa": "#186664",
  "#00a4db": "#0369a1",
  "#d73a49": "#b31d28",
});
const codeDark = recolor(prismThemes.dracula, { "rgb(98, 114, 164)": "#8b97c6" });

const defaultSiteUrl = "https://docs.editorakit.dev";
const defaultStorybookUrl = "https://storybook.editorakit.dev";
const siteUrl = (process.env.DOCS_SITE_URL || defaultSiteUrl).replace(/\/+$/, "");
const storybookUrl = (process.env.DOCS_STORYBOOK_URL || defaultStorybookUrl).replace(/\/+$/, "");
// The Editora home page (components, blocks, playgrounds). Set EDITORA_SITE_URL when it moves to its own domain.
const editoraUrl = (process.env.EDITORA_SITE_URL || "https://editorakit.dev").replace(/\/+$/, "");
const siteTitle = process.env.DOCS_SITE_TITLE || "Editora";
const siteDescription =
  process.env.DOCS_SITE_DESCRIPTION ||
  "Production-ready docs for Editora: core editor, React wrapper, plugins, themes, icons, and UI packages.";
const googleSiteVerification = process.env.GOOGLE_SITE_VERIFICATION;
const bingSiteVerification = process.env.BING_SITE_VERIFICATION;
const twitterHandle = process.env.DOCS_TWITTER_HANDLE;
const shouldNoIndex = /^(1|true|yes)$/i.test(process.env.DOCS_NO_INDEX || "");
// The docs moved to Cloudflare (wrangler.jsonc). The old Netlify site's production build only adds
// netlify-redirect/_redirects, which sends every old address to the same path on docs.editorakit.dev.
// Netlify deploy previews still build the full docs, for checking pull requests.
const isNetlifyProduction = process.env.NETLIFY === "true" && process.env.CONTEXT === "production";

// Page dates come from git. In a shallow clone every page seems to have changed in the newest commit, so then
// there are no dates at all: search engines stop trusting dates that are wrong. scripts/full-git-history.js
// (run before the build) fetches the history that a hosting service leaves out.
const hasPageDates = (() => {
  try {
    return execFileSync("git", ["rev-parse", "--is-shallow-repository"], { encoding: "utf8" }).trim() === "false";
  } catch {
    return false;
  }
})();

const hasAlgolia =
  Boolean(process.env.DOCSEARCH_APP_ID) &&
  Boolean(process.env.DOCSEARCH_API_KEY) &&
  Boolean(process.env.DOCSEARCH_INDEX_NAME);

const siteStructuredData = [
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: `${siteTitle} Documentation`,
    url: siteUrl,
    description: siteDescription,
    publisher: {
      "@type": "Organization",
      name: siteTitle,
      url: siteUrl,
    },
    inLanguage: "en",
  },
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: siteTitle,
    url: siteUrl,
    logo: `${siteUrl}/img/brand/editora_logo_blocks.svg`,
    sameAs: [
      "https://github.com/ajaykr089/Editora",
      "https://www.npmjs.com/package/@editora/core",
      editoraUrl,
      storybookUrl,
    ],
  },
];

const softwareStructuredData = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: siteTitle,
  alternateName: "Editora rich text editor",
  applicationCategory: "DeveloperApplication",
  applicationSubCategory: "Rich text editor / WYSIWYG editor library",
  operatingSystem: "Any (browser, Node.js)",
  description: siteDescription,
  url: siteUrl,
  downloadUrl: "https://www.npmjs.com/package/@editora/core",
  codeRepository: "https://github.com/ajaykr089/Editora",
  programmingLanguage: "TypeScript",
  license: "https://opensource.org/licenses/MIT",
  isAccessibleForFree: true,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

const config: Config = {
  title: siteTitle,
  tagline: "Open-source building blocks for writing apps: a rich text editor, document tools and a UI kit",
  favicon: "img/favicon-32.png",

  future: {
    v4: true,
  },

  url: siteUrl,
  baseUrl: "/",
  trailingSlash: false,
  staticDirectories: isNetlifyProduction ? ["static", "netlify-redirect"] : ["static"],
  noIndex: shouldNoIndex,

  organizationName: "editora",
  projectName: "editora-docs",

  onBrokenLinks: "throw",
  markdown: {
    hooks: {
      onBrokenMarkdownLinks: "throw",
    },
  },
  customFields: { editoraUrl },
  clientModules: [require.resolve("./src/css/fonts.js")],
  // Google Analytics, only after the visitor accepts. Copied from sites/web/public/consent.js.
  scripts: [{ src: "/consent.js", defer: true }],
  headTags: [
    {
      tagName: "link",
      attributes: {
        rel: "sitemap",
        type: "application/xml",
        href: `${siteUrl}/sitemap.xml`,
      },
    },
    {
      tagName: "link",
      attributes: {
        rel: "apple-touch-icon",
        sizes: "180x180",
        href: "/img/favicon-180.png",
      },
    },
    ...[...siteStructuredData, softwareStructuredData].map((item) => ({
      tagName: "script",
      attributes: {
        type: "application/ld+json",
      },
      innerHTML: JSON.stringify(item),
    })),
  ],

  i18n: {
    defaultLocale: "en",
    locales: ["en"],
  },

  presets: [
    [
      "classic",
      {
        docs: {
          sidebarPath: "./sidebars.ts",
          routeBasePath: "docs",
          editUrl: "https://github.com/ajaykr089/Editora/tree/main/examples/editora-docs/",
          // "Add it" (install / copy / shadcn) under the title of every ui-react component page.
          remarkPlugins: [addWithCli],
          showLastUpdateAuthor: hasPageDates,
          showLastUpdateTime: hasPageDates,
          includeCurrentVersion: true,
          lastVersion: "current",
          versions: {
            // The current docs are what most readers want, and they are the default version, so they are
            // labelled "Latest" in the version menu and carry no version badge. Only the old 1.0.0 pages do.
            current: {
              label: "Latest",
              badge: false,
            },
            // The frozen 1.0.0 snapshot mostly duplicates the current docs; keep
            // it reachable from the version dropdown but out of search results.
            "1.0.0": {
              noIndex: true,
            },
          },
        },
        blog: false,
        sitemap: {
          lastmod: hasPageDates ? "date" : null,
          changefreq: "weekly",
          priority: 0.6,
          // Duplicate component pages point their canonical URL at the other copy.
          ignorePatterns: ["/tags/**", "/404", "/404.html", "/search", ...Object.keys(CANONICAL_PATHS)],
          filename: "sitemap.xml",
        },
        theme: {
          // The shared tokens first, so custom.css can build on them.
          customCss: ["./src/css/editora-tokens.css", "./src/css/custom.css"],
        },
      } satisfies Preset.Options,
    ],
  ],

  themes: ["@docusaurus/theme-live-codeblock"],

  plugins: [
    liveCssPlugin,
    ...(!hasAlgolia
      ? [
          [
            "@easyops-cn/docusaurus-search-local",
            {
              indexDocs: true,
              indexPages: true,
              indexBlog: false,
              docsRouteBasePath: ["docs"],
              language: ["en"],
              hashed: true,
              highlightSearchTermsOnTargetPage: true,
              explicitSearchResultPath: true,
            },
          ],
        ]
      : []),
  ],

  themeConfig: {
    image: "img/editora-social-card.png",
    metadata: [
      {
        name: "description",
        content: siteDescription,
      },
      {
        name: "keywords",
        content:
          "editora, rich text editor, wysiwyg editor, react rich text editor, web components editor, open source wysiwyg, tinymce alternative, quill alternative, tiptap alternative, plugins, themes, ui-core, ui-react",
      },
      {
        name: "robots",
        content: shouldNoIndex
          ? "noindex, nofollow"
          : "index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1",
      },
      {
        name: "googlebot",
        content: shouldNoIndex
          ? "noindex, nofollow"
          : "index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1",
      },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Editora Docs" },
      {
        property: "og:image",
        content: `${siteUrl}/img/editora-social-card.png`,
      },
      { name: "twitter:card", content: "summary_large_image" },
      {
        name: "twitter:image",
        content: `${siteUrl}/img/editora-social-card.png`,
      },
      ...(twitterHandle ? [{ name: "twitter:site", content: twitterHandle }] : []),
      ...(googleSiteVerification
        ? [{ name: "google-site-verification", content: googleSiteVerification }]
        : []),
      ...(bingSiteVerification
        ? [{ name: "msvalidate.01", content: bingSiteVerification }]
        : []),
    ],
    navbar: {
      title: "Editora",
      logo: {
        alt: "Editora logo",
        src: "img/brand/editora_logo_blocks.svg",
        width: 28,
        height: 28,
      },
      // The shared Editora nav, the same on editora-free and Storybook.
      items: [
        { href: `${editoraUrl}/components/`, label: "Components", position: "left", target: "_self", className: "editora-site-link" },
        { href: `${editoraUrl}/blocks/`, label: "Blocks", position: "left", target: "_self", className: "editora-site-link" },
        { href: `${editoraUrl}/editor/`, label: "Editor", position: "left", target: "_self", className: "editora-site-link" },
        { href: `${editoraUrl}/react-native/`, label: "React Native", position: "left", target: "_self", className: "editora-site-link" },
        { href: `${editoraUrl}/themes/`, label: "Themes", position: "left", target: "_self", className: "editora-site-link" },
        { to: "/docs/intro", label: "Docs", position: "left", activeBaseRegex: "^/docs/" },
        { href: storybookUrl, label: "Playground", position: "left" },
        { type: "search", position: "right" },
        { type: "docsVersionDropdown", position: "right" },
        {
          href: "https://github.com/ajaykr089/Editora",
          label: "GitHub",
          position: "right",
        },
      ],
    },
    footer: {
      // Light, with the same columns as editora-free's footer.
      style: "light",
      links: [
        {
          title: "Product",
          items: [
            { label: "Home", href: editoraUrl, target: "_self", className: "editora-site-link" },
            { label: "Components", href: `${editoraUrl}/components/`, target: "_self", className: "editora-site-link" },
            { label: "Blocks", href: `${editoraUrl}/blocks/`, target: "_self", className: "editora-site-link" },
            { label: "Editor", href: `${editoraUrl}/editor/`, target: "_self", className: "editora-site-link" },
            { label: "React Native", href: `${editoraUrl}/react-native/`, target: "_self", className: "editora-site-link" },
            { label: "Themes", href: `${editoraUrl}/themes/`, target: "_self", className: "editora-site-link" },
          ],
        },
        {
          title: "Docs",
          items: [
            { label: "Installation", to: "/docs/getting-started/installation" },
            { label: "Quick start", to: "/docs/getting-started/quick-start" },
            { label: "API reference", to: "/docs/reference/api" },
            { label: "CLI", to: "/docs/reference/cli" },
            { label: "Using Editora with AI", to: "/docs/ai-usage" },
            { label: "components.json", href: `${siteUrl}/components.json` },
          ],
        },
        {
          title: "Compare",
          items: [
            { label: "Editor alternatives", to: "/docs/getting-started/alternatives" },
            { label: "TinyMCE vs Tiptap", to: "/docs/compare/tinymce-vs-tiptap" },
            { label: "TinyMCE alternatives", to: "/docs/compare/tinymce-alternatives" },
            { label: "TinyMCE premium plugins, free", to: "/docs/compare/tinymce-premium-plugins-free-alternatives" },
            { label: "Tiptap alternatives", to: "/docs/compare/tiptap-alternatives" },
            { label: "CKEditor alternatives", to: "/docs/compare/ckeditor-alternatives" },
            { label: "UI kit alternatives", to: "/docs/getting-started/ui-alternatives" },
            { label: "React Native and web libraries", to: "/docs/category/compare-libraries" },
            { label: "What's new", to: "/docs/whats-new" },
            { label: "Migration", to: "/docs/migration/versioning-and-releases" },
          ],
        },
        {
          title: "Community",
          items: [
            { label: "GitHub", href: "https://github.com/ajaykr089/Editora" },
            { label: "Releases", href: "https://github.com/ajaykr089/Editora/releases" },
            { label: "Why try Editora (dev.to)", href: "https://dev.to/ajaykr089/every-web-developer-should-try-editora-at-least-once-heres-why-2cag" },
            { label: "Contributing", to: "/docs/contributing/overview" },
            { label: "Getting help", to: "/docs/support" },
            { label: "Privacy", href: `${editoraUrl}/privacy/`, target: "_self", className: "editora-site-link" },
            { label: "npm", href: "https://www.npmjs.com/org/editora" },
            { label: "Storybook", href: storybookUrl },
          ],
        },
      ],
      // The button is shown and handled by consent.js, where analytics can run.
      copyright: `Copyright ${new Date().getFullYear()} Editora <button type="button" data-cookie-settings>Cookie settings</button>`,
    },
    prism: {
      theme: codeLight,
      darkTheme: codeDark,
      additionalLanguages: ["bash", "json", "yaml", "tsx", "typescript", "diff"],
    },
    colorMode: {
      // Dark by default for every visitor, as on editora-free; the switch still stores a choice.
      defaultMode: "dark",
      disableSwitch: false,
      respectPrefersColorScheme: false,
    },
    ...(hasAlgolia
      ? {
          algolia: {
            appId: process.env.DOCSEARCH_APP_ID ?? "",
            apiKey: process.env.DOCSEARCH_API_KEY ?? "",
            indexName: process.env.DOCSEARCH_INDEX_NAME ?? "",
            contextualSearch: true,
            searchPagePath: "search",
          },
        }
      : {}),
  } satisfies Preset.ThemeConfig,
};

export default config;
