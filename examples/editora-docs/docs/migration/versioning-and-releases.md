---
title: Versions, support and releases
description: "How Editora packages are versioned, what a patch or minor release may change, which React, Node and browser versions are supported, which releases get security fixes, and how every release is tested, published and verified."
keywords: [editora versioning, semver, behaviour change, deprecation, supported versions, security fixes, npm provenance, release process]
---

# Versions, support and releases

Every `@editora/*` package has its own version and its own `CHANGELOG.md`; a release only bumps the packages that changed. This page covers what those versions mean, what is supported, and how a release is made. The UI kit, which is 0.x, has its own page: [UI kit stability](./ui-stability.md).

## Which packages are where

| Packages | Version line | What a minor release may contain |
| --- | --- | --- |
| Editor: `@editora/core`, `@editora/react`, `@editora/plugins` and the single-plugin packages, `@editora/themes`, `@editora/light-code-editor`, `@editora/toast`, `@editora/cli`, `@editora/performance` | 1.x and later | Additions, and changes to default behaviour when needed (below). Public API is not removed. |
| UI kit: `@editora/ui-core`, `@editora/ui-react`, `@editora/icons`, `@editora/react-icons`, `@editora/ui-testing`, `@editora/codemods` | 0.x | Additions, and breaking changes when needed. See [UI kit stability](./ui-stability.md). |
| Content tools and newer plugins: `@editora/paste-cleaner`, `@editora/content-a11y`, `@editora/ai-review`, `@editora/agent`, `@editora/authorship`, `@editora/rich-text-convert`, `@editora/docx`, `@editora/pdf`, `@editora/email-html`, `@editora/markdown-editor`, `@editora/find-replace`, `@editora/markdown-shortcuts`, `@editora/toc`, `@editora/link-checker` | 0.x | Additions, and breaking changes when needed, announced the same way. |

npm's default `^` range already protects you on 0.x: `"@editora/docx": "^0.2.0"` installs 0.2.x and never 0.3.0.

## What each release may change (1.x packages)

- **Patch** (1.4.0 → 1.4.1): fixes only.
- **Minor** (1.4.x → 1.5.0): new features, and sometimes a change to what the editor does by default. Such a change is marked **Behaviour change** in the changelog, with the reason and the way to keep the old behaviour. Two examples:
  - core 1.1.0 made a bare `<editora-editor>` load a light default set of plugins; `plugins="all"` loads every plugin as before.
  - core 1.0.30 stopped the collaboration plugin from connecting to the public demo server unless you ask (`allowPublicDemoServer: true`).
- **Major** (1.x → 2.0): removes or renames public API. It ships with migration notes and, where the change can be applied mechanically, a codemod in [`@editora/codemods`](./ui-stability.md#codemods).

An option that no longer does anything is still accepted, so existing code does not break, and logs one console warning saying so. It is removed only in a major release.

## Supported versions

- **React**: `peerDependencies` allow React 16.8 to 20. Every change is tested with React 18, and the UI kit with React 18 and 19.
- **Browsers**: current Chrome, Edge, Firefox and Safari. Browser tests run in Chromium, Firefox and WebKit on every change.
- **Node**: the packages import in plain Node 16 and every later release (for server rendering, scripts and test runners). Every change imports each package on Node 16, 18, 20, 22, 24 and the newest release; the full test suite runs on Node 20 and 22.
- **Security fixes** go into the latest release of each package. See the [security policy](https://github.com/ajaykr089/Editora/blob/main/SECURITY.md) to report a vulnerability.

## How a release is made

1. Every change is a pull request. CI runs unit tests, typechecks, browser tests in three browsers, an accessibility (axe) check over every Storybook story in light and dark, screenshot comparisons, server-rendering import tests, React 19 checks, and size budgets for every UI component and editor plugin.
2. Each change that users will notice carries a [changeset](https://github.com/changesets/changesets) naming the packages and the kind of release.
3. The publish workflow runs on `main`: it builds everything, runs the tests again, checks that every package contains the files its `package.json` points to, bumps the versions, publishes to npm with [provenance](https://docs.npmjs.com/generating-provenance-statements), checks the published tarballs, and creates a GitHub Release per package with that version's changelog.

## Checking what you installed

Releases from December 2026 on carry npm provenance: a signed statement of the source commit and workflow that built them. Check the ones in your project with:

```bash
npm audit signatures
```

Release notes for every version are on [GitHub Releases](https://github.com/ajaykr089/Editora/releases).

## Documentation versions

These docs describe the latest release. Earlier snapshots (such as 1.0.0) are in the version menu.
