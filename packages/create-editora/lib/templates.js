"use strict";

/* The starters create-editora can make. Each one is a folder of examples/ in the Editora repository, copied into
 * templates/<name> when the package is built (scripts/build.js), so the published package works offline.
 *
 *   source  the folder in examples/
 *   run     the package.json script that starts it in development
 *   url     where it is served then
 *   demo    it has a demo account (described in its README)
 */
const templates = [
  {
    name: "editor",
    title: "Rich text editor",
    description: "React + Vite: one page with the editor, saved in the browser",
    source: "editor-starter",
    run: "dev",
    url: "http://localhost:5173"
  },
  {
    name: "react",
    title: "React app",
    description: "React + Vite: landing page, sign in, admin area, blog with the editor",
    source: "react-starter",
    run: "dev",
    url: "http://localhost:5173",
    demo: true
  },
  {
    name: "vue",
    title: "Vue app",
    description: "Vue 3 + Vite: the same app with Editora web components",
    source: "vue-starter",
    run: "dev",
    url: "http://localhost:5173",
    demo: true
  },
  {
    name: "angular",
    title: "Angular app",
    description: "Angular (standalone, signals): the same app with Editora web components",
    source: "angular-starter",
    run: "start",
    url: "http://localhost:4200",
    demo: true
  },
  {
    name: "svelte",
    title: "Svelte app",
    description: "Svelte 5 + SvelteKit: the same app with Editora web components",
    source: "svelte-starter",
    run: "dev",
    url: "http://localhost:5173",
    demo: true
  },
  {
    name: "express",
    title: "Express app",
    description: "Express + EJS, rendered on the server, with Editora web components",
    source: "express-starter",
    run: "start",
    url: "http://localhost:3000",
    demo: true
  }
];

const aliases = {
  "rich-text": "editor",
  "react-editor": "editor",
  vite: "react",
  "react-vite": "react",
  vue3: "vue",
  ng: "angular",
  sveltekit: "svelte",
  "svelte-kit": "svelte",
  node: "express",
  ejs: "express"
};

function findTemplate(name) {
  if (!name) return null;
  const key = String(name).trim().toLowerCase();
  const canonical = aliases[key] || key;
  return templates.find((template) => template.name === canonical) || null;
}

module.exports = { templates, findTemplate };
