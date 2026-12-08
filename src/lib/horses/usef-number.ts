export const USEF_NUMBER_MAX_LENGTH = 32;

export function validateUsefNumber(value: string | null | undefined) {
  const normalized = value?.trim() || "";

  if (normalized.length > USEF_NUMBER_MAX_LENGTH) {
    return { value: normalized, error: `USEF Number must be ${USEF_NUMBER_MAX_LENGTH} characters or fewer.` };
  }

  if (/[\p{Cc}\p{Cf}]/u.test(normalized)) {
    return { value: normalized, error: "USEF Number cannot contain control characters." };
  }

  return { value: normalized || null, error: null };
}
