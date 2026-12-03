import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { AssessmentAnswers } from "../lib/doshaAssessment";

const SAMPLE_ANSWERS: AssessmentAnswers = {
  bodyFrame: "Thin and Lean",
  paceOfWork: "Fast",
  bodyEnergy: "Low",
  hungerPattern: "Skips Meals",
  hairType: "Dry",
  sleepPattern: "Light Sleeper",
  mentalActivity: "Restless",
  voiceQuality: "Fast",
  jointStructure: "Light",
  skinType: "Dry",
  bodyOdor: "Mild",
};

describe("doshaApi & doshaService (FastAPI -> Neon layer)", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("VITE_DOSHA_API_URL", "https://api.vedicwell.test");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("saveAssessment sends POST /assessments with Bearer JWT", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "assess-123", saved: true }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { saveAssessment } = await import("../lib/doshaService");
    const res = await saveAssessment({
      userId: "user-123",
      accessToken: "jwt-token-abc",
      dominantDosha: "vata",
      vataScore: 9,
      pittaScore: 1,
      kaphaScore: 1,
      answers: SAMPLE_ANSWERS,
      confidence: 0.85,
      secondaryDosha: "Pitta",
      secondaryConfidence: 0.1,
      keyTraits: ["Lean Body Frame"],
      predictionSource: "api",
    });

    expect(res.error).toBeNull();
    expect(res.id).toBe("assess-123");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.vedicwell.test/assessments");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer jwt-token-abc");
  });

  it("saveGuestAssessment sends POST /assessments/guest without Authorization", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "guest-assess-456", saved: true }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { saveGuestAssessment } = await import("../lib/doshaService");
    const res = await saveGuestAssessment({
      guestSessionId: "guest-sess-789",
      dominantDosha: "vata",
      vataScore: 9,
      pittaScore: 1,
      kaphaScore: 1,
      answers: SAMPLE_ANSWERS,
      confidence: 0.8,
      predictionSource: "api",
    });

    expect(res.error).toBeNull();
    expect(res.id).toBe("guest-assess-456");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.vedicwell.test/assessments/guest");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBeUndefined();
  });

  it("fetchLatestUserDosha maps GET /assessments/latest response", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        assessment: {
          id: "assess-1",
          user_id: "user-1",
          dominant_dosha: "pitta",
          vata_score: 2,
          pitta_score: 8,
          kapha_score: 1,
          answers: SAMPLE_ANSWERS,
          confidence: 0.79,
          secondary_dosha: "vata",
          secondary_confidence: 0.15,
          prediction_source: "api",
          key_traits: ["High Body Energy"],
          status: "completed",
          created_at: "2026-12-03T10:00:00Z",
          updated_at: "2026-12-03T10:00:00Z",
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { fetchLatestUserDosha } = await import("../lib/doshaService");
    const record = await fetchLatestUserDosha("user-1", "jwt-token-abc");

    expect(record).not.toBeNull();
    expect(record?.dominantDosha).toBe("pitta");
    expect(record?.confidence).toBe(0.79);
    expect(record?.keyTraits).toEqual(["High Body Energy"]);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.vedicwell.test/assessments/latest");
  });

  it("claimGuestAssessmentApi sends POST /assessments/claim", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        assessment_id: "assess-999",
        dominant_dosha: "vata",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { claimGuestAssessmentApi } = await import("../lib/doshaApi");
    const res = await claimGuestAssessmentApi(
      "jwt-token-abc",
      "guest-sess-789",
      "assess-999"
    );

    expect(res.success).toBe(true);
    expect(res.assessment_id).toBe("assess-999");
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.vedicwell.test/assessments/claim");
  });

  it("saveSymptomHistoryApi sends POST /symptom-history with Bearer JWT", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "sym-1", saved: true }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { saveSymptomHistoryApi } = await import("../lib/doshaApi");
    const res = await saveSymptomHistoryApi("jwt-token-abc", {
      symptoms: "Mild bloating",
      doshaType: "vata",
      aiResponse: "Drink warm ginger tea.",
    });

    expect(res.saved).toBe(true);
    expect(res.id).toBe("sym-1");
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.vedicwell.test/symptom-history");
  });

  it("strips trailing slash from Render base URL and supports VITE_DOSHA_ML_SERVICE_URL fallback", async () => {
    vi.stubEnv("VITE_DOSHA_API_URL", "https://vedic-dosha-ml-api.onrender.com/");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: "ok", model_loaded: true }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { getDoshaApiBaseUrl, checkHealth } = await import("../lib/doshaApi");
    expect(getDoshaApiBaseUrl()).toBe("https://vedic-dosha-ml-api.onrender.com");
    const health = await checkHealth();
    expect(health.ok).toBe(true);
    expect(health.modelLoaded).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe("https://vedic-dosha-ml-api.onrender.com/health");
  });
});
