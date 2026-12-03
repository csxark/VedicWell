/**
 * Dosha Prediction & Backend API Client
 *
 * Calls the FastAPI backend for XGBoost model inference, Neon PostgreSQL
 * persistence (profiles, assessments, guest claiming, symptom history),
 * dynamic current DOSA retrieval, and recommendation models.
 * Automatically attaches Neon Managed Better Auth access tokens when available.
 * Falls back to local scoring when the backend is unavailable.
 */

import type { AssessmentAnswers, PredictionResult } from "./doshaAssessment";
import { scoreLocally } from "./doshaAssessment";
import { getRecommendationsForDosha, type DoshaRecommendations } from "./doshaRecommendations";

export function getDoshaApiBaseUrl(): string {
  const primary = import.meta.env.VITE_DOSHA_API_URL as string | undefined;
  if (primary !== undefined) {
    return primary.trim().replace(/\/$/, "");
  }
  const alias = import.meta.env.VITE_DOSHA_ML_SERVICE_URL as string | undefined;
  if (alias !== undefined) {
    return alias.trim().replace(/\/$/, "");
  }
  return import.meta.env.DEV && import.meta.env.MODE !== "test"
    ? "http://localhost:8000"
    : "";
}

export interface ApiProfile {
  id: string;
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  dominant_dosha: "vata" | "pitta" | "kapha" | null;
  vata_percentage: number;
  pitta_percentage: number;
  kapha_percentage: number;
  assessment_completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface ApiAssessmentRow {
  id: string;
  user_id: string | null;
  dominant_dosha: string;
  vata_score: number;
  pitta_score: number;
  kapha_score: number;
  answers: any;
  confidence: number;
  secondary_dosha: string | null;
  secondary_confidence: number | null;
  prediction_source: string;
  key_traits: string[];
  status: string;
  created_at: string;
  updated_at: string;
}

export interface ApiSymptomRecord {
  id: string;
  user_id: string;
  symptoms: string;
  dosha_type: string | null;
  additional_context: string | null;
  ai_response: string | null;
  created_at: string;
  updated_at: string;
}

export interface SaveAssessmentRequest {
  dominantDosha: "vata" | "pitta" | "kapha";
  vataScore: number;
  pittaScore: number;
  kaphaScore: number;
  answers: AssessmentAnswers;
  confidence: number;
  secondaryDosha?: string;
  secondaryConfidence?: number;
  keyTraits?: string[];
  predictionSource?: "api" | "local" | "simple";
}

export interface PredictResponse {
  result: PredictionResult;
  source: "api" | "local";
  saved?: boolean;
  assessmentId?: string;
  error?: string;
}

export interface BackendCurrentDosha {
  userId: string;
  dominantDosha: "Vata" | "Pitta" | "Kapha";
  confidence?: number;
  secondaryDosha?: string;
  secondaryConfidence?: number;
  vataScore?: number;
  pittaScore?: number;
  kaphaScore?: number;
  keyTraits?: string[];
  assessmentId?: string;
  assessedAt?: string;
}

/**
 * Helper to fetch with a universal AbortController timeout (compatible with
 * all browsers and jsdom test environments where AbortSignal.timeout may be absent).
 */
async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Wake Render Web Service from cold sleep by polling the health endpoint.
 * Retries up to `maxRetries` times with increasing delays.
 */
async function wakeBackend(maxRetries = 3): Promise<boolean> {
  const apiUrl = getDoshaApiBaseUrl();
  if (!apiUrl) return false;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const res = await fetchWithTimeout(
        `${apiUrl}/health`,
        { method: "GET" },
        8_000
      );
      if (res.ok) return true;
    } catch {
      // Network error or timeout — container is spinning up
    }
    if (attempt < maxRetries - 1) {
      await new Promise((r) => setTimeout(r, (attempt + 1) * 1000));
    }
  }
  return false;
}

/**
 * Call the backend to predict the user's dosha.
 */
export async function predictDosha(
  answers: AssessmentAnswers,
  token?: string
): Promise<PredictResponse> {
  const correlationId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `cid-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const apiUrl = getDoshaApiBaseUrl();
  if (!apiUrl) {
    console.info("assessment_predict_fallback", { correlationId, reason: "api_url_unconfigured" });
    return {
      result: scoreLocally(answers),
      source: "local",
      saved: false,
      error: "VITE_DOSHA_API_URL not configured",
    };
  }

  let apiHost = apiUrl;
  try {
    apiHost = new URL(apiUrl).host;
  } catch {
    // keep raw apiUrl
  }

  // Wake backend if cold
  const alive = await wakeBackend();
  if (!alive) {
    console.warn("assessment_predict_fallback", { correlationId, apiHost, reason: "health_unreachable" });
    return {
      result: scoreLocally(answers),
      source: "local",
      saved: false,
      error: "Backend did not respond after retries",
    };
  }

  try {
    console.info("assessment_predict_start", {
      correlationId,
      apiHost,
      fieldCount: Object.keys(answers).length,
    });
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "X-Correlation-ID": correlationId,
    };
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    const res = await fetchWithTimeout(
      `${apiUrl}/predict`,
      {
        method: "POST",
        headers,
        body: JSON.stringify(answers),
      },
      15_000
    );

    if (!res.ok) {
      throw new Error(`Backend responded with status ${res.status}`);
    }

    const data = await res.json();
    console.info("assessment_predict_result", {
      correlationId,
      apiHost,
      status: res.status,
      source: "api",
      primaryDosha: data.primaryDosha,
    });
    return {
      result: {
        primaryDosha: data.primaryDosha,
        confidence: data.confidence,
        secondaryDosha: data.secondaryDosha,
        secondaryConfidence: data.secondaryConfidence,
        keyTraits: data.keyTraits,
      },
      source: "api",
      saved: data.saved || false,
      assessmentId: data.assessmentId,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Request failed";
    console.warn("assessment_predict_error", { correlationId, apiHost, error: message });
    return {
      result: scoreLocally(answers),
      source: "local",
      saved: false,
      error: message,
    };
  }
}

/**
 * Retrieves the current authenticated user's authoritative latest DOSA.
 */
export async function getCurrentDosha(token?: string): Promise<BackendCurrentDosha | null> {
  const apiUrl = getDoshaApiBaseUrl();
  if (!apiUrl || !token) return null;

  try {
    const res = await fetchWithTimeout(
      `${apiUrl}/current-dosha`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
      8_000
    );

    if (res.status === 200) {
      return await res.json();
    }
  } catch (err) {
    console.warn("Backend getCurrentDosha error, using fallback:", err);
  }
  return null;
}

/**
 * Retrieves personalized recommendations for the authenticated user from backend.
 * Falls back to client-side recommendation engine if backend is unavailable.
 */
export async function getRecommendations(
  token?: string,
  fallbackDosha: "vata" | "pitta" | "kapha" = "vata",
  fallbackSecondary?: string | null
): Promise<DoshaRecommendations> {
  const apiUrl = getDoshaApiBaseUrl();
  if (apiUrl && token) {
    try {
      const res = await fetchWithTimeout(
        `${apiUrl}/recommendations`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
        8_000
      );

      if (res.status === 200) {
        const data = await res.json();
        return {
          dominantDosha: data.dominantDosha,
          secondaryDosha: data.secondaryDosha,
          tagline: data.tagline,
          element: data.element,
          description: data.description,
          dietGuidance: data.dietGuidance,
          lifestyleRituals: data.lifestyleRituals.map((r: any) =>
            typeof r === "string" ? { title: r, time: "", description: "" } : r
          ),
          herbalSupport: data.herbalSupport.map((h: any) =>
            typeof h === "string" ? { herb: h, purpose: "" } : h
          ),
          yogaAndPranayama: data.yogaAndPranayama,
          foodsToFavor: data.foodsToFavor,
          foodsToAvoid: data.foodsToAvoid,
        };
      }
    } catch (err) {
      console.warn("Backend getRecommendations error, using local engine:", err);
    }
  }

  // Fallback to local recommendation engine
  return getRecommendationsForDosha(fallbackDosha, fallbackSecondary);
}

/**
 * Health check endpoint for FastAPI backend.
 */
export async function checkHealth(): Promise<{
  ok: boolean;
  modelLoaded?: boolean;
  databaseConfigured?: boolean;
}> {
  const apiUrl = getDoshaApiBaseUrl();
  if (!apiUrl) return { ok: false };
  try {
    const res = await fetchWithTimeout(`${apiUrl}/health`, {}, 5_000);
    if (!res.ok) return { ok: false };
    const data = await res.json();
    return {
      ok: data.status === "ok",
      modelLoaded: data.model_loaded,
      databaseConfigured: data.database_configured,
    };
  } catch {
    return { ok: false };
  }
}

async function apiJsonRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "DELETE";
    token?: string;
    body?: unknown;
    timeoutMs?: number;
  } = {}
): Promise<T> {
  const apiUrl = getDoshaApiBaseUrl();
  if (!apiUrl) {
    throw new Error("VITE_DOSHA_API_URL is not configured");
  }

  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.token) {
    headers["Authorization"] = `Bearer ${options.token}`;
  }

  const res = await fetchWithTimeout(
    `${apiUrl}${path}`,
    {
      method: options.method || "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    },
    options.timeoutMs ?? 12_000
  );

  if (!res.ok) {
    let detail = `Backend responded with status ${res.status}`;
    try {
      const errJson = await res.json();
      if (errJson?.detail) {
        detail = typeof errJson.detail === "string" ? errJson.detail : JSON.stringify(errJson.detail);
      }
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(detail);
  }

  return (await res.json()) as T;
}

export async function fetchProfileApi(token: string): Promise<ApiProfile> {
  return apiJsonRequest<ApiProfile>("/profile", { token });
}

export async function updateProfileApi(
  token: string,
  updates: { fullName?: string | null; avatarUrl?: string | null }
): Promise<ApiProfile> {
  return apiJsonRequest<ApiProfile>("/profile", {
    method: "PUT",
    token,
    body: updates,
  });
}

export async function saveAssessmentApi(
  token: string,
  payload: SaveAssessmentRequest
): Promise<{ id: string; saved: boolean }> {
  return apiJsonRequest<{ id: string; saved: boolean }>("/assessments", {
    method: "POST",
    token,
    body: payload,
  });
}

export async function saveGuestAssessmentApi(
  payload: SaveAssessmentRequest & { guestSessionId: string }
): Promise<{ id: string; saved: boolean }> {
  return apiJsonRequest<{ id: string; saved: boolean }>("/assessments/guest", {
    method: "POST",
    body: payload,
  });
}

export async function claimGuestAssessmentApi(
  token: string,
  guestSessionId: string,
  assessmentId: string
): Promise<{ success: boolean; assessment_id?: string; dominant_dosha?: string; reason?: string }> {
  return apiJsonRequest("/assessments/claim", {
    method: "POST",
    token,
    body: { guestSessionId, assessmentId },
  });
}

export async function fetchLatestAssessmentApi(
  token: string
): Promise<ApiAssessmentRow | null> {
  const res = await apiJsonRequest<{ assessment: ApiAssessmentRow | null }>(
    "/assessments/latest",
    { token }
  );
  return res.assessment;
}

export async function fetchAssessmentHistoryApi(
  token: string,
  includeIncomplete = false
): Promise<ApiAssessmentRow[]> {
  const qs = includeIncomplete ? "?includeIncomplete=true" : "";
  const res = await apiJsonRequest<{ assessments: ApiAssessmentRow[] }>(
    `/assessments/history${qs}`,
    { token }
  );
  return res.assessments || [];
}

export async function fetchSymptomHistoryApi(
  token: string
): Promise<ApiSymptomRecord[]> {
  const res = await apiJsonRequest<{ records: ApiSymptomRecord[] }>(
    "/symptom-history",
    { token }
  );
  return res.records || [];
}

export async function saveSymptomHistoryApi(
  token: string,
  payload: {
    symptoms: string;
    doshaType?: string | null;
    additionalContext?: string | null;
    aiResponse?: string | null;
  }
): Promise<{ id: string; saved: boolean }> {
  return apiJsonRequest<{ id: string; saved: boolean }>("/symptom-history", {
    method: "POST",
    token,
    body: payload,
  });
}
