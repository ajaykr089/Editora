import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { installTheme } from "./lib/theme";
import { App } from "./App";
import "./styles.css";

// The theme's colours go in before anything renders, so there is no flash of the wrong theme.
installTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
