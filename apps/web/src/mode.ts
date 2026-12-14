import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { useAuth } from "./auth";

/** Operating mode from the server setting app.mode: "full" or "lite" (الوضع المبسّط). */
export function useMode(): "full" | "lite" {
  const { me } = useAuth();
  const q = useQuery({ queryKey: ["config"], queryFn: () => api.get<{ mode: "full" | "lite" }>("/api/config"), enabled: !!me, staleTime: 60_000 });
  return q.data?.mode === "lite" ? "lite" : "full";
}

/** Screens kept in lite mode: items & balances, material requests with approval, counting, and administration. */
export const LITE_PATHS = new Set(["/", "/items", "/warehouses", "/requests", "/direct-receipts", "/stock", "/approvals", "/counts",
  "/users", "/roles", "/settings", "/audit"]);
