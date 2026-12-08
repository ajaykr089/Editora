import { requireUser } from "#lib/guards.ts";

// Signed-out visitors go to sign in, and come back here afterwards.
export const load = ({ url }) => requireUser(url);
