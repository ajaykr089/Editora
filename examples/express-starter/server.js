// Express + EJS pages built with Editora UI web components.
//   npm start  ->  http://localhost:3000   (demo sign-in: demo@example.com / editora-demo)
import express from "express";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { csrfCheck, sessions, takeFlash } from "./lib/session.js";
import { themeStylesheet } from "./lib/theme.js";
import { findUser } from "./lib/users.js";
import { appRoutes } from "./routes/app.js";
import { authRoutes } from "./routes/auth.js";
import { siteRoutes } from "./routes/site.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const packageDir = (name) => path.dirname(require.resolve(`${name}/package.json`));
const production = process.env.NODE_ENV === "production";

export function createApp() {
  const app = express();
  app.set("view engine", "ejs");
  app.set("views", path.join(here, "views"));
  app.disable("x-powered-by");
  if (production) app.set("trust proxy", 1);

  // Editora's browser files, straight from node_modules: no bundler. Each component is its own ES
  // module (/vendor/ui-core/button.esm.js); the import map in views/partials/head.ejs points
  // @editora/icons at /vendor/icons for the components that load icons.
  const cache = { maxAge: production ? "7d" : 0 };
  app.use("/vendor/ui-core", express.static(path.join(packageDir("@editora/ui-core"), "dist"), cache));
  app.use("/vendor/icons", express.static(path.join(packageDir("@editora/icons"), "dist"), cache));
  // The rich text editor (<editora-editor>) for the post editor: one module, and its plugins as files it loads.
  app.use("/vendor/core", express.static(path.join(packageDir("@editora/core"), "dist"), cache));
  app.use(express.static(path.join(here, "public"), cache));

  // Posts are HTML from the editor, so forms may be larger than a sign-in form.
  app.use(express.urlencoded({ extended: false, limit: "300kb" }));
  app.use(sessions({ secure: production }));

  // What every template can use.
  const theme = themeStylesheet();
  app.use((req, res, next) => {
    res.locals.themeCss = theme;
    res.locals.themeChoice = ["light", "dark"].includes(req.cookies.theme) ? req.cookies.theme : "";
    res.locals.path = req.path;
    res.locals.user = req.session.userId ? findUser(req.session.userId) : null;
    res.locals.flash = takeFlash(req);
    next();
  });
  // After the locals above, so its "form expired" page has everything a template needs.
  app.use(csrfCheck);

  app.use(siteRoutes());
  app.use(authRoutes());
  app.use("/app", appRoutes());

  app.use((req, res) => {
    res.status(404).render("error", {
      title: "Page not found",
      code: 404,
      message: "There is no page at this address. It may have moved, or the link may be wrong.",
    });
  });
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).render("error", {
      title: "Something went wrong",
      code: 500,
      message: "The server could not finish this request. Try again in a moment.",
    });
  });
  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  createApp().listen(port, () => console.log(`Editora Express starter on http://localhost:${port}`));
}
