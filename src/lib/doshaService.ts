/**
 * Dosha Persistence and Query Service (via FastAPI + Neon PostgreSQL)
 *
 * Routes all relational assessment persistence and queries through the
 * controlled FastAPI backend while preserving existing caller interfaces.
 * Neon Managed Better Auth is used to obtain the active session JWT when
 * callers do not pass `accessToken` explicitly.
 */

import { getNeonAccessToken } from "@/lib/authClient";
import {
  checkHealth,
  fetchAssessmentHistoryApi,
  fetchLatestAssessmentApi,
  saveAssessmentApi,
  saveGuestAssessmentApi,
  type ApiAssessmentRow,
} from "./doshaApi";
import type { AssessmentAnswers } from "./doshaAssessment";

export interface PersistAssessmentParams {
  userId: string;
  accessToken?: string;
  dominantDosha: "vata" | "pitta" | "kapha";
  vataScore: number;
  pittaScore: number;
  kaphaScore: number;
  answers: AssessmentAnswers;
  confidence: number;
  secondaryDosha?: string;
  secondaryConfidence?: number;
  keyTraits?: string[];
  predictionSource?: "api" | "local";
}

export interface UserDoshaRecord {
  id: string;
  userId: string;
  dominantDosha: "vata" | "pitta" | "kapha";
  confidence: number;
  secondaryDosha?: string | null;
  secondaryConfidence?: number | null;
  vataScore: number;
  pittaScore: number;
  kaphaScore: number;
  keyTraits?: string[];
  status?: string;
  createdAt: string;
  updatedAt?: string;
  answers: any;
}

export interface PersistGuestAssessmentParams {
  guestSessionId: string;
  dominantDosha: "vata" | "pitta" | "kapha";
  vataScore: number;
  pittaScore: number;
  kaphaScore: number;
  answers: AssessmentAnswers;
  confidence: number;
  secondaryDosha?: string;
  secondaryConfidence?: number;
  keyTraits?: string[];
  predictionSource?: "api" | "local";
}

async function resolveAccessToken(explicitToken?: string): Promise<string | null> {
  if (explicitToken) return explicitToken;
  return getNeonAccessToken();
}

function mapAssessmentRow(row: ApiAssessmentRow): UserDoshaRecord {
  const answers = row.answers as any;
  const mlMeta = answers?._ml_prediction || {};
  return {
    id: row.id,
    userId: row.user_id || "",
    dominantDosha: (row.dominant_dosha?.toLowerCase() || "vata") as "vata" | "pitta" | "kapha",
    confidence: row.confidence ?? mlMeta.confidence ?? 0.75,
    secondaryDosha: row.secondary_dosha ?? mlMeta.secondaryDosha ?? null,
    secondaryConfidence: row.secondary_confidence ?? mlMeta.secondaryConfidence ?? null,
    vataScore: row.vata_score,
    pittaScore: row.pitta_score,
    kaphaScore: row.kapha_score,
    keyTraits: row.key_traits ?? mlMeta.keyTraits ?? [],
    status: row.status || "completed",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    answers,
  };
}

/**
 * Persists an unauthenticated guest assessment via FastAPI -> Neon PostgreSQL.
 */
export async function saveGuestAssessment(
  params: PersistGuestAssessmentParams
): Promise<{ id?: string; error: Error | null }> {
  try {
    const {
      guestSessionId,
      dominantDosha,
      vataScore,
      pittaScore,
      kaphaScore,
      answers,
      confidence,
      secondaryDosha,
      secondaryConfidence,
      keyTraits,
      predictionSource = "api",
    } = params;

    if (!guestSessionId) {
      throw new Error("guestSessionId is required for guest assessment persistence");
    }

    const safeTraits = Array.isArray(keyTraits) ? keyTraits : [];
    const safeConfidence = typeof confidence === "number" && !isNaN(confidence) ? confidence : 0.75;
    const safeSecondaryConfidence =
      typeof secondaryConfidence === "number" && !isNaN(secondaryConfidence) ? secondaryConfidence : undefined;

    const res = await saveGuestAssessmentApi({
      guestSessionId,
      dominantDosha: dominantDosha.toLowerCase() as "vata" | "pitta" | "kapha",
      vataScore: vataScore ?? 0,
      pittaScore: pittaScore ?? 0,
      kaphaScore: kaphaScore ?? 0,
      answers,
      confidence: safeConfidence,
      secondaryDosha: secondaryDosha?.toLowerCase() || undefined,
      secondaryConfidence: safeSecondaryConfidence,
      keyTraits: safeTraits,
      predictionSource,
    });

    return { id: res.id, error: null };
  } catch (err) {
    return { error: err instanceof Error ? err : new Error(String(err)) };
  }
}

/**
 * Persists an authenticated assessment and updates the user's profile via FastAPI -> Neon.
 */
export async function saveAssessment(
  params: PersistAssessmentParams
): Promise<{ id?: string; error: Error | null }> {
  try {
    const {
      userId,
      accessToken,
      dominantDosha,
      vataScore,
      pittaScore,
      kaphaScore,
      answers,
      confidence,
      secondaryDosha,
      secondaryConfidence,
      keyTraits,
      predictionSource = "api",
    } = params;

    if (!userId) {
      throw new Error("userId is required to persist an authenticated assessment");
    }
    if (!dominantDosha) {
      throw new Error("dominantDosha is required to persist an assessment");
    }

    const token = await resolveAccessToken(accessToken);
    if (!token) {
      throw new Error("Active session token is required to persist an assessment");
    }

    const safeTraits = Array.isArray(keyTraits) ? keyTraits : [];
    const safeConfidence = typeof confidence === "number" && !isNaN(confidence) ? confidence : 0.75;
    const safeSecondaryConfidence =
      typeof secondaryConfidence === "number" && !isNaN(secondaryConfidence) ? secondaryConfidence : undefined;

    const res = await saveAssessmentApi(token, {
      dominantDosha: dominantDosha.toLowerCase() as "vata" | "pitta" | "kapha",
      vataScore: vataScore ?? 0,
      pittaScore: pittaScore ?? 0,
      kaphaScore: kaphaScore ?? 0,
      answers,
      confidence: safeConfidence,
      secondaryDosha: secondaryDosha?.toLowerCase() || undefined,
      secondaryConfidence: safeSecondaryConfidence,
      keyTraits: safeTraits,
      predictionSource,
    });

    return { id: res.id, error: null };
  } catch (err) {
    console.error("saveAssessment unexpected error:", err);
    return { error: err instanceof Error ? err : new Error("Failed to save assessment") };
  }
}

/**
 * Queries the latest completed DOSA assessment for the authenticated user via FastAPI -> Neon.
 */
export async function fetchLatestUserDosha(
  userId: string,
  accessToken?: string
): Promise<UserDoshaRecord | null> {
  if (!userId) return null;

  try {
    const token = await resolveAccessToken(accessToken);
    if (!token) return null;

    const row = await fetchLatestAssessmentApi(token);
    return row ? mapAssessmentRow(row) : null;
  } catch (err) {
    console.error("fetchLatestUserDosha error:", err);
    return null;
  }
}

/**
 * Queries all historical assessments for the authenticated user ordered newest to oldest.
 */
export async function fetchUserDoshaHistory(
  userId: string,
  accessToken?: string,
  includeIncomplete = false
): Promise<UserDoshaRecord[]> {
  if (!userId) return [];

  try {
    const token = await resolveAccessToken(accessToken);
    if (!token) return [];

    const rows = await fetchAssessmentHistoryApi(token, includeIncomplete);
    return rows.map(mapAssessmentRow);
  } catch (err) {
    console.error("fetchUserDoshaHistory error:", err);
    return [];
  }
}

export interface DatabaseReadinessReport {
  isReady: boolean;
  profilesTableExists: boolean;
  assessmentsTableExists: boolean;
  guestSupportEnabled: boolean;
  error?: string;
}

/**
 * Checks FastAPI backend & Neon database configuration readiness.
 */
export async function checkDatabaseReadiness(): Promise<DatabaseReadinessReport> {
  try {
    const health = await checkHealth();
    const ready = Boolean(health.ok && health.databaseConfigured);
    return {
      isReady: ready,
      profilesTableExists: ready,
      assessmentsTableExists: ready,
      guestSupportEnabled: ready,
      error: ready ? undefined : "Backend or Neon database is not configured/reachable.",
    };
  } catch (err) {
    return {
      isReady: false,
      profilesTableExists: false,
      assessmentsTableExists: false,
      guestSupportEnabled: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
