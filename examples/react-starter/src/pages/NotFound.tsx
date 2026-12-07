import { useNavigate } from "react-router";
import { PublicPage } from "../components/Site";
import { NotFoundBlock } from "../components/editora/blocks/block-not-found";
import { usePageTitle } from "../lib/page";

export function NotFound() {
  usePageTitle("Page not found");
  return <NotFoundContent />;
}

/** The 404 page, also shown for a blog address with no post. */
export function NotFoundContent() {
  const navigate = useNavigate();
  return (
    <PublicPage>
      <NotFoundBlock
        homeHref="/"
        links={[
          { label: "Blog", href: "/blog" },
          { label: "Pricing", href: "/#pricing" },
          { label: "Sign in", href: "/sign-in" },
        ]}
        onSearch={(query) => navigate(`/blog?q=${encodeURIComponent(query)}`)}
      />
    </PublicPage>
  );
}
