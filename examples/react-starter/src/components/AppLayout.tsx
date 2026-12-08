// The signed-in area: the app shell block around whichever admin page is open.
import { Outlet, useLocation, useNavigate } from "react-router";
import { Button, Icon } from "@editora/ui-react";
import { useAuth } from "../lib/auth-context";
import { AppShellBlock, type AppShellNavItem } from "./editora/blocks/block-app-shell";
import { ThemeToggle } from "./Site";

const NAV: AppShellNavItem[] = [
  { label: "Dashboard", href: "/app" },
  { label: "Orders", href: "/app/orders" },
  { label: "Posts", href: "/app/posts" },
  { label: "Workflow", href: "/app/workflow" },
  { label: "Settings", href: "/app/settings" },
];

/** The navigation entry for this address: the longest one it starts with, so /app/orders/1101 is under Orders. */
function currentEntry(pathname: string): string {
  return (
    NAV.filter((entry) => pathname === entry.href || pathname.startsWith(`${entry.href}/`)).sort((a, b) => b.href.length - a.href.length)[0]
      ?.href ?? "/app"
  );
}

export function AppLayout() {
  const { user, signOut } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (
    <AppShellBlock
      title="Acme"
      nav={NAV}
      current={currentEntry(pathname)}
      user={user ?? undefined}
      actions={
        <>
          <Button href="/" variant="ghost" size="sm">
            View the site
          </Button>
          <ThemeToggle />
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await signOut();
              navigate("/sign-in", { replace: true });
            }}
          >
            <Icon slot="prefix" name="logout" decorative /> Sign out
          </Button>
        </>
      }
    >
      <div className="app-page">
        <Outlet />
      </div>
    </AppShellBlock>
  );
}
