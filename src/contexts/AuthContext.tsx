import { createContext, useContext, useEffect, useRef, useState, ReactNode } from "react";
import { authClient, getNeonAccessToken, isNeonAuthConfigured } from "@/lib/authClient";
import {
  readGuestCache,
  clearGuestCache,
} from "@/lib/guestDoshaCache";
import {
  claimGuestAssessmentApi,
  fetchProfileApi,
  updateProfileApi,
} from "@/lib/doshaApi";
import { saveAssessment } from "@/lib/doshaService";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  image?: string | null;
  createdAt: string;
}

export interface AuthSession {
  access_token: string;
  user: AuthUser;
}

export interface Profile {
  id: string;
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  dominant_dosha: "vata" | "pitta" | "kapha" | null;
  vata_percentage: number;
  pitta_percentage: number;
  kapha_percentage: number;
  assessment_completed?: boolean;
  created_at: string;
  updated_at: string;
}

interface AuthContextType {
  user: AuthUser | null;
  session: AuthSession | null;
  profile: Profile | null;
  loading: boolean;
  signUp: (email: string, password: string, fullName?: string) => Promise<{ data: any; error: Error | null }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  updateProfile: (updates: Partial<Profile>) => Promise<{ error: Error | null }>;
  refreshProfile: () => Promise<void>;
  refreshSession: () => Promise<void>;
  getAccessToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

let activeClaimPromise: Promise<void> | null = null;
let activeClaimKey: string | null = null;

function mapNeonUser(raw: any): AuthUser {
  const created = raw?.createdAt
    ? typeof raw.createdAt === "string"
      ? raw.createdAt
      : new Date(raw.createdAt).toISOString()
    : new Date().toISOString();

  return {
    id: String(raw.id),
    email: String(raw.email || ""),
    name: String(raw.name || ""),
    emailVerified: Boolean(raw.emailVerified),
    image: raw.image ?? null,
    createdAt: created,
  };
}

/**
 * Attempts to claim a pending guest assessment after a user signs in or signs up.
 * Dual-resilience strategy:
 * 1. If an assessment row exists in Neon with guest_session_id, calls FastAPI
 *    POST /assessments/claim (which executes atomic FOR UPDATE SKIP LOCKED claim).
 * 2. If no DB row exists (cache.assessmentId is absent), persists the cached
 *    assessment directly through FastAPI POST /assessments.
 */
async function tryClaimGuestAssessment(
  userId: string,
  accessToken?: string | null
): Promise<void> {
  const cache = readGuestCache();
  if (!cache || !accessToken) return;

  const claimKey = `${cache.guestSessionId}:${userId}`;

  if (activeClaimPromise && activeClaimKey === claimKey) {
    await activeClaimPromise;
    return;
  }

  if (activeClaimPromise) {
    try {
      await activeClaimPromise;
    } catch {
      // Ignore errors from the previous claim
    }
  }

  const currentCache = readGuestCache();
  if (!currentCache) return;

  const targetSessionId = currentCache.guestSessionId;
  const currentClaimKey = `${targetSessionId}:${userId}`;

  activeClaimKey = currentClaimKey;
  activeClaimPromise = (async () => {
    try {
      let claimed = false;

      if (currentCache.assessmentId && currentCache.guestSessionId) {
        try {
          const data = await claimGuestAssessmentApi(
            accessToken,
            currentCache.guestSessionId,
            currentCache.assessmentId
          );

          if (data?.success) {
            claimed = true;
            console.info("Guest assessment successfully claimed via API:", currentCache.assessmentId);
          } else {
            console.warn("Guest claim returned:", data?.reason);
          }
        } catch (claimErr) {
          console.warn("Guest API claim error:", claimErr);
        }
      }

      if (!claimed && !currentCache.assessmentId && currentCache.answers && currentCache.primaryDosha) {
        const dominantDosha = currentCache.primaryDosha.toLowerCase() as "vata" | "pitta" | "kapha";
        const { error: saveError } = await saveAssessment({
          userId,
          accessToken,
          dominantDosha,
          vataScore: currentCache.vataScore,
          pittaScore: currentCache.pittaScore,
          kaphaScore: currentCache.kaphaScore,
          answers: currentCache.answers,
          confidence: currentCache.confidence,
          secondaryDosha: currentCache.secondaryDosha,
          secondaryConfidence: currentCache.secondaryConfidence,
          keyTraits: currentCache.keyTraits,
          predictionSource: "api",
        });

        if (!saveError) {
          claimed = true;
          console.info("Guest assessment directly persisted for authenticated user:", userId);
        } else {
          console.warn("Direct guest assessment persistence notice:", saveError.message);
        }
      }

      if (claimed) {
        const latestCache = readGuestCache();
        if (latestCache && latestCache.guestSessionId === targetSessionId) {
          clearGuestCache();
        }
      }
    } catch (err) {
      console.warn("Unexpected error during guest claim:", err);
    } finally {
      if (activeClaimKey === currentClaimKey) {
        activeClaimPromise = null;
        activeClaimKey = null;
      }
    }
  })();

  await activeClaimPromise;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data: betterSession, isPending: sessionPending, refetch } = authClient.useSession();

  const [user, setUser] = useState<AuthUser | null>(null);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const syncCounterRef = useRef(0);

  const fetchProfile = async (accessToken?: string | null) => {
    if (!accessToken) return null;
    try {
      const data = await fetchProfileApi(accessToken);
      return data as Profile;
    } catch (error) {
      console.error("Error fetching profile:", error);
      return null;
    }
  };

  const hydrateAuthenticatedUser = async (rawUser: any) => {
    const syncId = ++syncCounterRef.current;
    const mappedUser = mapNeonUser(rawUser);
    const token = await getNeonAccessToken();

    if (syncId !== syncCounterRef.current) return null;

    setUser(mappedUser);
    setSession(token ? { access_token: token, user: mappedUser } : null);

    if (token) {
      await tryClaimGuestAssessment(mappedUser.id, token);
      const profileData = await fetchProfile(token);
      if (syncId === syncCounterRef.current) {
        setProfile(profileData);
      }
    } else if (syncId === syncCounterRef.current) {
      setProfile(null);
    }

    if (syncId === syncCounterRef.current) {
      setLoading(false);
    }
    return token;
  };

  useEffect(() => {
    if (!isNeonAuthConfigured) {
      setUser(null);
      setSession(null);
      setProfile(null);
      setLoading(false);
      return;
    }

    if (sessionPending) {
      return;
    }

    if (betterSession?.user) {
      hydrateAuthenticatedUser(betterSession.user).catch((err) => {
        console.warn("Session hydration notice:", err);
        setLoading(false);
      });
    } else {
      syncCounterRef.current += 1;
      setUser(null);
      setSession(null);
      setProfile(null);
      setLoading(false);
    }
  }, [betterSession?.user?.id, betterSession?.user?.emailVerified, sessionPending]);

  const getAccessToken = async () => {
    const fresh = await getNeonAccessToken();
    if (fresh && user) {
      setSession({ access_token: fresh, user });
      return fresh;
    }
    return fresh ?? session?.access_token ?? null;
  };

  const refreshProfile = async () => {
    if (!user) return;
    const token = await getAccessToken();
    if (token) {
      const profileData = await fetchProfile(token);
      setProfile(profileData);
    }
  };

  const refreshSession = async () => {
    if (!isNeonAuthConfigured) return;
    try {
      await refetch();
      const { data } = await authClient.getSession();
      if (data?.user) {
        await hydrateAuthenticatedUser(data.user);
      } else {
        setUser(null);
        setSession(null);
        setProfile(null);
      }
    } catch (err) {
      console.warn("Session refresh notice:", err);
    }
  };

  const signUp = async (email: string, password: string, fullName?: string) => {
    if (!isNeonAuthConfigured) {
      return { data: null, error: new Error("Neon Auth is not configured (VITE_NEON_AUTH_URL missing)") };
    }

    try {
      const displayName = fullName?.trim() || email.split("@")[0] || "User";
      const result = await authClient.signUp.email({
        email,
        password,
        name: displayName,
      });

      if (result?.error) {
        return { data: null, error: new Error(result.error.message || "Registration failed") };
      }

      if (result?.data?.user) {
        const token = await hydrateAuthenticatedUser(result.data.user);
        try {
          await refetch();
        } catch {
          // Non-fatal refetch error
        }
        return {
          data: {
            user: mapNeonUser(result.data.user),
            session: token ? { access_token: token } : null,
          },
          error: null,
        };
      }

      return { data: result?.data ?? null, error: null };
    } catch (err) {
      return {
        data: null,
        error: err instanceof Error ? err : new Error("Registration failed"),
      };
    }
  };

  const signIn = async (email: string, password: string) => {
    if (!isNeonAuthConfigured) {
      return { error: new Error("Neon Auth is not configured (VITE_NEON_AUTH_URL missing)") };
    }

    try {
      const result = await authClient.signIn.email({
        email,
        password,
      });

      if (result?.error) {
        return { error: new Error(result.error.message || "Invalid email or password") };
      }

      if (result?.data?.user) {
        await hydrateAuthenticatedUser(result.data.user);
        try {
          await refetch();
        } catch {
          // Non-fatal refetch error
        }
      }

      return { error: null };
    } catch (err) {
      return {
        error: err instanceof Error ? err : new Error("Invalid email or password"),
      };
    }
  };

  const signOut = async () => {
    syncCounterRef.current += 1;
    try {
      if (isNeonAuthConfigured) {
        await authClient.signOut();
      }
    } catch (err) {
      console.warn("Sign out notice:", err);
    }
    setUser(null);
    setSession(null);
    setProfile(null);
    clearGuestCache();
  };

  const updateProfile = async (updates: Partial<Profile>) => {
    const token = await getAccessToken();
    if (!user || !token) {
      return { error: new Error("Not authenticated") };
    }

    try {
      const payload: { fullName?: string | null; avatarUrl?: string | null } = {};
      if ("full_name" in updates) {
        payload.fullName = updates.full_name ?? null;
      }
      if ("avatar_url" in updates) {
        payload.avatarUrl = updates.avatar_url ?? null;
      }

      const updated = await updateProfileApi(token, payload);
      setProfile(updated as Profile);
      return { error: null };
    } catch (err) {
      return { error: err instanceof Error ? err : new Error("Failed to update profile") };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        loading,
        signUp,
        signIn,
        signOut,
        updateProfile,
        refreshProfile,
        refreshSession,
        getAccessToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
