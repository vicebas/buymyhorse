export const API_ERROR_CODES = [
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
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export type ApiErrorResponse = {
  code: ApiErrorCode;
  error: string;
  fieldErrors?: Record<string, string[]>;
  retryable?: boolean;
};

export function createApiError(
  code: ApiErrorCode,
  error: string,
  options: Pick<ApiErrorResponse, "fieldErrors" | "retryable"> = {}
): ApiErrorResponse {
  return {
    code,
    error,
    ...(options.fieldErrors ? { fieldErrors: options.fieldErrors } : {}),
    ...(typeof options.retryable === "boolean" ? { retryable: options.retryable } : {}),
  };
}
