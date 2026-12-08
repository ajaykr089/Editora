import { useCallback, useEffect, useRef } from "react";
import { Route, Routes, useLocation, useNavigate } from "react-router";
import { AlertDialogProvider, NavigationProvider } from "@editora/ui-react";
import { AuthProvider, RequireAuth } from "./lib/auth-context";
import { AppLayout } from "./components/AppLayout";
import { Landing } from "./pages/Landing";
import { Blog } from "./pages/Blog";
import { BlogPost } from "./pages/BlogPost";
import { SignIn } from "./pages/SignIn";
import { SignUp } from "./pages/SignUp";
import { NotFound } from "./pages/NotFound";
import { Dashboard } from "./pages/app/Dashboard";
import { Orders } from "./pages/app/Orders";
import { OrderPage } from "./pages/app/Order";
import { Posts } from "./pages/app/Posts";
import { PostEditor } from "./pages/app/PostEditor";
import { Settings } from "./pages/app/Settings";
import { Workflow } from "./pages/app/Workflow";

export function App() {
  const navigate = useNavigate();
  // Editora's links (sidebar, breadcrumbs, pagination, link buttons) go through React Router.
  const go = useCallback((href: string) => navigate(href), [navigate]);
  useRouterLinks(go);
  useFocusOnNavigation();

  return (
    <NavigationProvider navigate={go}>
      <AlertDialogProvider>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/blog" element={<Blog />} />
            <Route path="/blog/:slug" element={<BlogPost />} />
            <Route path="/sign-in" element={<SignIn />} />
            <Route path="/sign-up" element={<SignUp />} />
            <Route
              path="/app"
              element={
                <RequireAuth>
                  <AppLayout />
                </RequireAuth>
              }
            >
              <Route index element={<Dashboard />} />
              <Route path="orders" element={<Orders />} />
              <Route path="orders/:id" element={<OrderPage />} />
              <Route path="posts" element={<Posts />} />
              <Route path="posts/new" element={<PostEditor />} />
              <Route path="posts/:id" element={<PostEditor />} />
              <Route path="workflow" element={<Workflow />} />
              <Route path="settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AuthProvider>
      </AlertDialogProvider>
    </NavigationProvider>
  );
}

/**
 * Plain <a href="/..."> links (the copied blocks use them) open in the app instead of loading the page again.
 * Links with a target, a download, another origin, or a modifier key held keep the browser's behaviour.
 */
function useRouterLinks(go: (href: string) => void) {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.composedPath().find((node): node is HTMLAnchorElement => node instanceof HTMLAnchorElement);
      if (!link || !link.href || link.target || link.hasAttribute("download")) return;
      const url = new URL(link.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search && url.hash) return; // a jump within the page
      event.preventDefault();
      go(url.pathname + url.search + url.hash);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [go]);
}

/**
 * After moving to another page, focus goes to its main region, so a screen reader starts reading the new
 * page and the keyboard starts from its top, as with a full page load. Each page names itself with
 * usePageTitle().
 */
function useFocusOnNavigation() {
  const { pathname } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    // Wait a frame for the new page to render.
    requestAnimationFrame(() => document.querySelector<HTMLElement>("main")?.focus({ preventScroll: true }));
  }, [pathname]);
}
