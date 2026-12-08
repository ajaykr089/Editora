import { getDashboard } from "#lib/api/orders.ts";

export const load = () => ({ dashboard: getDashboard() });
