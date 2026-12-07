import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { MIN_PASSWORD } from "../api/auth";
import { ApiError } from "../api/store";
import { safeNext, useAuth } from "../lib/auth-context";
import { usePageTitle } from "../lib/page";
import { SignupBlock, type SignupBlockProps } from "../components/editora/blocks/block-signup";
import { AuthPage } from "./SignIn";

export function SignUp() {
  usePageTitle("Create your account");
  const { user, ready, signUp } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const [error, setError] = useState<string>();
  const [errors, setErrors] = useState<SignupBlockProps["errors"]>({});

  if (ready && user) return <Navigate to={next} replace />;

  return (
    <AuthPage>
      <SignupBlock
        minLength={MIN_PASSWORD}
        error={error}
        errors={errors}
        signInHref={`/sign-in${params.get("next") ? `?next=${encodeURIComponent(next)}` : ""}`}
        termsHref="/#faq"
        privacyHref="/#faq"
        onSubmit={async (values) => {
          setError(undefined);
          setErrors({});
          try {
            await signUp(values);
            navigate(next, { replace: true });
          } catch (problem) {
            if (problem instanceof ApiError) {
              setErrors(problem.fields);
              setError(problem.message);
            } else setError("Something went wrong. Try again.");
          }
        }}
      />
    </AuthPage>
  );
}
