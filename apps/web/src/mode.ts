import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { useAuth } from "./auth";

/** Operating mode from the server setting app.mode: "full" or "lite" (الوضع المبسّط). */
interface Config { mode: "full" | "lite"; roles?: string[] | null }
function useConfig() {
  const { me } = useAuth();
  return useQuery({ queryKey: ["config"], queryFn: () => api.get<Config>("/api/config"), enabled: !!me, staleTime: 60_000 });
}
export function useMode(): "full" | "lite" {
  return useConfig().data?.mode === "lite" ? "lite" : "full";
}
/** Roles offered when assigning (setting roles.enabled); null = every role. */
export function useEnabledRoles(): string[] | null {
  return useConfig().data?.roles ?? null;
}

/** Screens kept in lite mode: items & balances, material requests with approval, counting, and administration. */
export const LITE_PATHS = new Set(["/", "/items", "/warehouses", "/requests", "/direct-receipts", "/stock", "/approvals", "/counts",
  "/users", "/roles", "/settings", "/audit"]);
