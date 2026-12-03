import { describe, it, expect } from "vitest";
import {
  SignUpFormSchema,
  SignInFormSchema,
  ProfileUpdateSchema,
  SymptomCheckerInputSchema,
  AssessmentAnswersSchema,
} from "@/lib/validation/schemas";

describe("Zod v4 validation schemas", () => {
  it("validates SignUpFormSchema and returns field issues cleanly", () => {
    const ok = SignUpFormSchema.safeParse({
      fullName: "Maya Sharma",
      email: "  Maya.Sharma@Example.com ",
      password: "StrongPassword!99",
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.email).toBe("maya.sharma@example.com");
    }

    const badDisposable = SignUpFormSchema.safeParse({
      fullName: "asdf",
      email: "test@mailinator.com",
      password: "password123",
    });
    expect(badDisposable.success).toBe(false);
    if (!badDisposable.success) {
      expect(badDisposable.error.issues.length).toBeGreaterThanOrEqual(3);
      const msgs = badDisposable.error.issues.map((i) => i.message).join(" | ");
      expect(msgs).toContain("valid personal name");
      expect(msgs).toContain("Disposable");
      expect(msgs).toContain("too common");
    }
  });

  it("rejects missing required fields with expected Zod v4 messages", () => {
    const missing = SignInFormSchema.safeParse({});
    expect(missing.success).toBe(false);
    if (!missing.success) {
      const msgs = missing.error.issues.map((i) => i.message);
      expect(msgs).toContain("Email is required");
      expect(msgs).toContain("Password is required");
    }
  });

  it("sanitizes HTML in SymptomCheckerInputSchema and validates ProfileUpdateSchema", () => {
    const sym = SymptomCheckerInputSchema.safeParse({
      symptoms: "<b>Mild headache</b> and fatigue",
      doshaType: "pitta",
      additionalContext: "",
    });
    expect(sym.success).toBe(true);
    if (sym.success) {
      expect(sym.data.symptoms).toBe("Mild headache and fatigue");
    }

    const prof = ProfileUpdateSchema.safeParse({ fullName: "Aarav Patel" });
    expect(prof.success).toBe(true);
  });

  it("rejects invalid assessment enum choices", () => {
    const badEnum = AssessmentAnswersSchema.safeParse({
      bodyFrame: "InvalidChoice",
    });
    expect(badEnum.success).toBe(false);
    if (!badEnum.success) {
      expect(badEnum.error.issues[0]?.message).toContain("bodyFrame must be");
    }
  });
});
