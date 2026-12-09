// Registers the Editora components the public pages use. Each import defines one custom element, and a
// bundler keeps only these. To use another component, import its entry here: @editora/ui-core/<name>.
// The signed-in area's components are in app-elements.ts, loaded with that area, so a visitor to the
// landing page does not download the sidebar, the charts and the rest.
import "@editora/ui-core/button";
import "@editora/ui-core/icon";
import "@editora/ui-core/badge";
import "@editora/ui-core/card";
import "@editora/ui-core/alert";
import "@editora/ui-core/accordion";
import "@editora/ui-core/input";
import "@editora/ui-core/password-field";
import "@editora/ui-core/checkbox";
import "@editora/ui-core/empty-state";
import "@editora/ui-core/skeleton";
import { addIcons } from "@editora/ui-core/add-icons";
import {
  arrowLeftIcon, arrowRightIcon, cartIcon, chartLineIcon, checkIcon, dashboardIcon, externalLinkIcon, fileTextIcon, inboxIcon,
  lockIcon, logoutIcon, menuIcon, moonIcon, pencilIcon, playIcon, plusIcon, receiptIcon, searchIcon, sparklesIcon, sunIcon, trashIcon,
  settingsIcon, usersIcon, walletIcon, workflowIcon, xIcon,
} from "@editora/icons/glyphs";

// Only these icons are bundled; add the ones your pages use.
addIcons(
  arrowLeftIcon, arrowRightIcon, cartIcon, chartLineIcon, checkIcon, dashboardIcon, externalLinkIcon, fileTextIcon, inboxIcon,
  lockIcon, logoutIcon, menuIcon, moonIcon, pencilIcon, playIcon, plusIcon, receiptIcon, searchIcon, sparklesIcon, sunIcon, trashIcon,
  settingsIcon, usersIcon, walletIcon, workflowIcon, xIcon,
);
