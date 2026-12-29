# Editora Examples

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/


This directory contains example projects demonstrating different use cases of the Editora Rich Text Editor (v1.0.3).

## 📁 Examples

### App starters

The React, Vue, Svelte and Angular starters are the same small business app: a landing page, a blog, sign-in, and an admin
area with a dashboard, orders, posts written with the rich text editor, and settings. The Express starter is a
server-rendered app built the same way. Copy one to start a project:

| Starter | Stack |
| --- | --- |
| [`react-starter/`](react-starter/) | React 19, Vite, React Router, `@editora/ui-react` and copied blocks |
| [`vue-starter/`](vue-starter/) | Vue 3, Vite, Vue Router, Editora web components |
| [`svelte-starter/`](svelte-starter/) | Svelte 5, SvelteKit (single-page app), Editora web components |
| [`angular-starter/`](angular-starter/) | Angular 22 (standalone, signals, zoneless), Editora web components |
| [`express-starter/`](express-starter/) | Express and EJS, server-rendered forms, no build step |

```bash
cd examples/vue-starter
npm install
npm run dev
```

### Mobile apps

| App | What it shows |
| --- | --- |
| [`react-native-app/`](react-native-app/) | Sitebook, an app made with 15 React Native packages: reports with photos, AI corrections, signatures, PDF, chat, a plan, tables and charts. Expo SDK 58, runs in Expo Go |
| [`react-native-expo/`](react-native-expo/) | The rich text editor alone, with Expo |

### 1. Basic React Example (`basic/`)
Simple React editor setup with essential plugins. Great for getting started with Editora in React applications.

```bash
cd examples/basic
npm install
npm run dev
```

Features:
- Bold, italic, underline, strikethrough formatting
- Headings (H1-H6)
- Lists (bullet and numbered)
- Links and basic text formatting
- Undo/redo functionality

### 2. Vanilla HTML Example (`vanilla-html/`)
Pure HTML/CSS/JavaScript implementation without any framework dependencies.

```bash
# Simply open the file in your browser
open examples/vanilla-html/index.html
```

Features:
- Framework-agnostic implementation
- Custom toolbar with JavaScript event handlers
- Real-time content updates

### 3. Editora Toast (`editora-toast/`)
Standalone CodeSandbox-ready Vite example for `@editora/toast`.

```bash
cd examples/editora-toast
npm install
npm run dev
```

Features:
- stacked and expandable toast layouts
- title/description content, rich colors, action/cancel buttons
- promise, progress, important, duplicate-safe, and custom-rendered toasts
- headless state subscription with `toast.subscribe()`

### 4. Web Component Examples
Standalone HTML files demonstrating web component usage:

#### Basic Web Component (`webcomponent-basic.html`)
```bash
open examples/webcomponent-basic.html
```

#### Advanced Web Component (`webcomponent-advanced.html`)
```bash
open examples/webcomponent-advanced.html
```

#### All Plugins Web Component (`webcomponent-all-plugins.html`)
```bash
open examples/webcomponent-all-plugins.html
```

#### Toolbar Test (`webcomponent-toolbar-test.html`)
```bash
open examples/webcomponent-toolbar-test.html
```

#### Integration Lab (`web/webcomponent-integration-lab.html`)
Multi-instance command-routing test harness for safe webcomponent verification before React parity work.

```bash
# from repo root
python3 -m http.server 8000
# open
http://localhost:8000/examples/web/webcomponent-integration-lab.html
```

#### Security + Autosave Lab (`web/webcomponent-security-autosave-lab.html`)
Dedicated multi-instance harness for validating:
- `autosave` (`enabled`, `intervalMs`, `storageKey`, `provider`, `apiUrl`)
- `security` (`sanitizeOnInput`, `sanitizeOnPaste`)
- Runtime config updates via `setConfig(...)`

```bash
# from repo root
python3 -m http.server 8000
# open
http://localhost:8000/examples/web/webcomponent-security-autosave-lab.html
```

#### Performance + Accessibility Lab (`web/webcomponent-performance-accessibility-lab.html`)
Dedicated harness for validating:
- `performance.debounceInputMs`
- `performance.viewportOnlyScan`
- `accessibility.enableARIA`
- `accessibility.keyboardNavigation`
- `accessibility.checker`

```bash
# from repo root
python3 -m http.server 8000
# open
http://localhost:8000/examples/web/webcomponent-performance-accessibility-lab.html
```

Features:
- Zero framework dependencies
- Declarative plugin configuration
- Customizable toolbar layouts
- All 37+ native plugins available

### 5. Legacy Static Docs (`web/`)
Legacy static HTML documentation website.

```bash
cd examples/web
# Open index.html in browser or serve with a local server
python3 -m http.server 8000
# Visit http://localhost:8000
```

Includes:
- Installation guides (NPM, CDN, Source)
- Feature documentation
- API reference
- Code examples
- Plugin documentation
- Keyboard shortcuts guide

### 6. Professional Docs (Docusaurus) (`editora-docs/`)
Modern documentation site with structured navigation, themed UI, package references, and migration-ready markdown content.

```bash
cd examples/editora-docs
npm install
npm run start
```

Includes:
- Professional landing page and docs layout
- Getting started, guides, package docs, plugin docs, and API/FAQ sections
- Mapped coverage of existing `examples/web/docs` topics

### 7. Hospital Management Admin (`hospital-management/`)
Frontend-first SaaS-grade hospital admin dashboard built with the Editora UI ecosystem.

```bash
cd examples/hospital-management
npm install
npm run dev
```

Includes:
- App shell (sidebar/topbar/breadcrumb/command palette/quick actions)
- Auth UX (login, forgot password, role-guarded routing, forbidden/not-found)
- Dashboard, Patients, Appointments, Staff/RBAC, Wards, Pharmacy, Lab, Billing, Reports, Settings
- In-memory API + TanStack Query + RHF/Zod forms
- Toasts, confirmations, loading/empty/error states

### 8. ui-core Direct in Vue (`ui-core-vue-direct/`)
Vue 3 example using `@editora/ui-core` custom elements directly.

```bash
source /usr/local/opt/nvm/nvm.sh
nvm use 22.12.0
npm run build --prefix packages/ui-core
npm run dev --prefix examples/ui-core-vue-direct
```

Includes:
- standalone component imports
- direct `CustomEvent` handling from Vue
- direct `ui-sortable` property assignment through refs

### 9. ui-core Direct in Svelte (`ui-core-svelte-direct/`)
Svelte 3 showcase of `@editora/ui-core` components. To start a Svelte 5 app, copy [`svelte-starter/`](svelte-starter/) instead.

```bash
source /usr/local/opt/nvm/nvm.sh
nvm use 22.12.0
npm run build --prefix packages/ui-core
npm run dev --prefix examples/ui-core-svelte-direct
```

Includes:
- direct custom element markup
- `on:*` handlers for `CustomEvent` payloads
- `bind:this` for `ui-sortable` property bridging

### 9. ui-core Direct in Angular (`ui-core-angular-direct/`)
Production-style Angular integration example showing direct `ui-core` usage.

This example is documented and source-backed, but not runnable in the current workspace because the Angular bootstrap/compiler packages are not installed locally.

Includes:
- `CUSTOM_ELEMENTS_SCHEMA`
- direct custom event handling
- `@ViewChild` for `ui-sortable` property assignment

### 10. Collaborative Editor (`collaborative/`)
Editor with comments, mentions, and real-time collaboration features.

```bash
cd examples/collaborative
npm install
npm run dev
```

## 🚀 Quick Start

Each example is a standalone project with its own dependencies. To run any example:

1. Navigate to the example directory
2. Install dependencies: `npm install`
3. Start dev server: `npm run dev`
4. Open browser at `http://localhost:3000` (or specified port)

## 📚 Learn More

- [Main Documentation](../README.md)
- [@editora/react Documentation](../packages/react/README.md)
- [@editora/plugins Documentation](../packages/plugins/README.md)
- [@editora/themes Documentation](../packages/themes/README.md)
