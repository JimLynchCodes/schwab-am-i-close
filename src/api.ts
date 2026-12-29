import type { HoldingsSnapshot } from "../shared/types";
import { apiUrl } from "./publicConfig";

export interface AuthStatus {
  configured: boolean;
  missing?: string[];
  authenticated: boolean;
  accessExpiresAt: number | null;
  refreshExpiresAt: number | null;
}

export async function fetchAuthStatus(signal?: AbortSignal): Promise<AuthStatus> {
  let response: Response;
  try {
    response = await fetch(apiUrl("/api/auth/status"), { signal });
  } catch {
    throw new Error(
      "Could not read sign-in status. The page could not reach the API. Open http://127.0.0.1:5173 and keep npm run dev running.",
    );
  }
  if (!response.ok) throw new Error("Could not read sign-in status");
  return (await response.json()) as AuthStatus;
}

export async function fetchHoldings(signal?: AbortSignal): Promise<HoldingsSnapshot> {
  const response = await fetch(apiUrl("/api/holdings"), { signal });
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(body.error || `Could not load holdings (${response.status})`);
  return body as HoldingsSnapshot;
}

export async function logoutLive(): Promise<void> {
  const response = await fetch(apiUrl("/api/auth/logout"), { method: "POST" });
  if (!response.ok) throw new Error("Could not sign out");
}
