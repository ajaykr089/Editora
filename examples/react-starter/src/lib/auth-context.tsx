// Who is signed in, for every page. Pages call useAuth(); the admin routes are wrapped in <RequireAuth>.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { currentUser, signIn as apiSignIn, signOut as apiSignOut, signUp as apiSignUp, type SignUp, type User } from "../api/auth";

type AuthValue = {
  user: User | null;
  /** False until the first check of the session is done. */
  ready: boolean;
  signIn: (email: string, password: string) => Promise<User>;
  signUp: (values: SignUp) => Promise<User>;
  signOut: () => Promise<void>;
  /** Puts a changed user (after saving the profile) in place. */
  setUser: (user: User) => void;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    currentUser().then((found) => {
      if (!live) return;
      setUser(found);
      setReady(true);
    });
    return () => {
      live = false;
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const signedIn = await apiSignIn(email, password);
    setUser(signedIn);
    return signedIn;
  }, []);
  const signUp = useCallback(async (values: SignUp) => {
    const created = await apiSignUp(values);
    setUser(created);
    return created;
  }, []);
  const signOut = useCallback(async () => {
    await apiSignOut();
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, ready, signIn, signUp, signOut, setUser }), [user, ready, signIn, signUp, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth() needs an <AuthProvider> above it.");
  return value;
}

/** Sends signed-out visitors to sign in, and back here afterwards. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return null;
  if (!user) {
    const next = location.pathname + location.search;
    return <Navigate to={`/sign-in?next=${encodeURIComponent(next)}`} replace />;
  }
  return <>{children}</>;
}

/** Where to go after signing in: only ever a page of this app. */
export function safeNext(next: string | null, fallback = "/app"): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}
