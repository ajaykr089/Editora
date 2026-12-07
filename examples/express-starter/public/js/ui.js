// Registers the Editora web components the pages use, the icons they show, and the theme toggle.
// Each import defines one custom element; elements on a page come to life as their module loads.
// Every module is a separate file the browser caches, so later pages load almost nothing.
import "/vendor/ui-core/layout.esm.js";
import "/vendor/ui-core/app-header.esm.js";
import "/vendor/ui-core/sidebar.esm.js";
import "/vendor/ui-core/button.esm.js";
import "/vendor/ui-core/icon.esm.js";
import "/vendor/ui-core/badge.esm.js";
import "/vendor/ui-core/card.esm.js";
import "/vendor/ui-core/avatar.esm.js";
import "/vendor/ui-core/alert.esm.js";
import "/vendor/ui-core/accordion.esm.js";
import "/vendor/ui-core/input.esm.js";
import "/vendor/ui-core/password-field.esm.js";
import "/vendor/ui-core/checkbox.esm.js";
import "/vendor/ui-core/switch.esm.js";
import "/vendor/ui-core/select.esm.js";
import "/vendor/ui-core/separator.esm.js";
import "/vendor/ui-core/page-header.esm.js";
import "/vendor/ui-core/stat.esm.js";
import "/vendor/ui-core/chart.esm.js";
import "/vendor/ui-core/data-table.esm.js";
import "/vendor/ui-core/pagination.esm.js";
import "/vendor/ui-core/empty-state.esm.js";
import { addIcons } from "/vendor/ui-core/add-icons.esm.js";
import {
  arrowRightIcon, cartIcon, chartLineIcon, checkIcon, dashboardIcon, downloadIcon, inboxIcon, lockIcon,
  logoutIcon, menuIcon, moonIcon, receiptIcon, searchIcon, settingsIcon, sparklesIcon, sunIcon, usersIcon,
  walletIcon, xIcon,
} from "/vendor/icons/glyphs.esm.js";

// Only these icons are sent to the browser; add the ones your pages use.
addIcons(
  arrowRightIcon, cartIcon, chartLineIcon, checkIcon, dashboardIcon, downloadIcon, inboxIcon, lockIcon,
  logoutIcon, menuIcon, moonIcon, receiptIcon, searchIcon, settingsIcon, sparklesIcon, sunIcon, usersIcon,
  walletIcon, xIcon,
);

// Theme toggle: the server writes the choice back on <html data-theme> on the next page, from a cookie.
const root = document.documentElement;
const isDark = () =>
  root.dataset.theme === "dark" || (!root.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);

function showToggleState() {
  for (const button of document.querySelectorAll('[data-action="toggle-theme"]')) {
    button.setAttribute("aria-label", isDark() ? "Use the light theme" : "Use the dark theme");
    button.querySelector("ui-icon")?.setAttribute("name", isDark() ? "sun" : "moon");
  }
}

document.addEventListener("click", (event) => {
  if (!event.target.closest?.('[data-action="toggle-theme"]')) return;
  const next = isDark() ? "light" : "dark";
  root.dataset.theme = next;
  document.cookie = `theme=${next}; path=/; max-age=31536000; samesite=lax`;
  showToggleState();
});
showToggleState();
