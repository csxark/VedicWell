/**
 * Neon Managed Better Auth Client (React + Vite)
 *
 * Uses @neon/auth with BetterAuthReactAdapter against the branch's public
 * VITE_NEON_AUTH_URL endpoint. Never embeds database credentials or secrets.
 */

import { createAuthClient } from "@neon/auth";
import { BetterAuthReactAdapter } from "@neon/auth/react/adapters";

const NEON_AUTH_URL = (
  import.meta.env.VITE_NEON_AUTH_URL as string | undefined
)?.trim();

export const isNeonAuthConfigured = Boolean(NEON_AUTH_URL);

export const authClient = createAuthClient(
  NEON_AUTH_URL || "http://localhost:8080/auth",
  {
    adapter: BetterAuthReactAdapter(),
  }
);

/**
 * Retrieve a fresh short-lived Neon Managed Better Auth JWT (`EdDSA`)
 * for authenticating requests to the FastAPI backend.
 */
export async function getNeonAccessToken(): Promise<string | null> {
  if (!isNeonAuthConfigured) return null;
  try {
    // 1. Primary path in @neon/auth: getSession() injects the `set-auth-jwt`
    //    header into `session.data.session.token` and checks TTL expiration.
    const sessionRes = await authClient.getSession();
    const sessionToken = (
      sessionRes?.data?.session as { token?: string } | undefined
    )?.token;
    if (sessionToken && sessionToken.split(".").length === 3) {
      return sessionToken;
    }

    // 2. Fallback: explicit /token endpoint (handling either direct { token }
    //    or cached getSession shape { session: { token } }).
    const { data, error } = await authClient.token();
    if (error || !data) return null;
    const raw = data as { token?: string; session?: { token?: string } };
    const candidate = raw.token ?? raw.session?.token ?? null;
    return candidate && candidate.split(".").length === 3 ? candidate : null;
  } catch {
    return null;
  }
}
