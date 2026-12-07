import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { Alert } from "@editora/ui-react";
import { ApiError } from "../api/store";
import { safeNext, useAuth } from "../lib/auth-context";
import { usePageTitle } from "../lib/page";
import { Brand, ThemeToggle } from "../components/Site";
import { LoginBlock } from "../components/editora/blocks/block-login";

export function SignIn() {
  usePageTitle("Sign in");
  const { user, ready, signIn } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const [error, setError] = useState<string>();

  if (ready && user) return <Navigate to={next} replace />;

  return (
    <AuthPage>
      <Alert tone="info" variant="soft" title="Demo account" live={false}>
        Sign in with <strong>demo@example.com</strong> and the password <strong>editora-demo</strong>.
      </Alert>
      <LoginBlock
        providers={[]}
        defaultEmail="demo@example.com"
        signUpHref={`/sign-up${params.get("next") ? `?next=${encodeURIComponent(next)}` : ""}`}
        error={error}
        onSubmit={async ({ email, password }) => {
          setError(undefined);
          try {
            await signIn(email, password);
            navigate(next, { replace: true });
          } catch (problem) {
            setError(problem instanceof ApiError ? problem.message : "Something went wrong. Try again.");
          }
        }}
      />
    </AuthPage>
  );
}

/** The sign-in and sign-up pages: the logo, the card, and a way home. */
export function AuthPage({ children }: { children: React.ReactNode }) {
  return (
    <main id="main" tabIndex={-1} className="auth-main">
      <div className="auth-top">
        <Brand />
        <ThemeToggle />
      </div>
      <div className="auth-card">{children}</div>
    </main>
  );
}
