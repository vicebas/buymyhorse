import { describe, expect, it } from "vitest";

import { API_ERROR_CODES, createApiError } from "@/lib/api/errors";

describe("API error contract", () => {
  it("contains every Stage 0 error code", () => {
    expect(API_ERROR_CODES).toEqual([
      "UNAUTHORIZED",
      "FORBIDDEN",
      "NOT_FOUND",
      "VALIDATION_ERROR",
      "CONFLICT",
      "QUOTA_EXCEEDED",
      "UNSUPPORTED_MEDIA_TYPE",
      "RATE_LIMITED",
      "STORAGE_ERROR",
      "UPSTREAM_UNAVAILABLE",
    ]);
  });

  it("serializes field errors and retryability only when supplied", () => {
    expect(createApiError("NOT_FOUND", "Horse not found.")).toEqual({
      code: "NOT_FOUND",
      error: "Horse not found.",
    });
    expect(
      createApiError("VALIDATION_ERROR", "Check the form.", {
        fieldErrors: { description: ["Description is required."] },
        retryable: false,
      })
    ).toEqual({
      code: "VALIDATION_ERROR",
      error: "Check the form.",
      fieldErrors: { description: ["Description is required."] },
      retryable: false,
    });
  });
});
