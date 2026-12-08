export type HorseMediaPlanItem = {
  id: string;
  source: "existing-primary" | "media";
  mediaId?: string;
  isPrimary: boolean;
};

export function parseHorseMediaPlan(value: FormDataEntryValue | null): HorseMediaPlanItem[] | null {
  if (typeof value !== "string" || !value.trim()) return null;

  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return null;

    const valid = parsed.every((item): item is HorseMediaPlanItem => {
      if (!item || typeof item !== "object") return false;
      const candidate = item as Partial<HorseMediaPlanItem>;
      const baseValid = (
        typeof candidate.id === "string" &&
        (candidate.source === "existing-primary" || candidate.source === "media") &&
        (candidate.mediaId === undefined || typeof candidate.mediaId === "string") &&
        typeof candidate.isPrimary === "boolean"
      );
      return baseValid && (
        (candidate.source === "media" && Boolean(candidate.mediaId)) ||
        (candidate.source === "existing-primary" && candidate.mediaId === undefined)
      );
    });
    return valid ? parsed : null;
  } catch {
    return null;
  }
}

export function selectedMediaIds(plan: HorseMediaPlanItem[]) {
  return plan
    .filter((item) => item.source === "media" && item.mediaId)
    .map((item) => item.mediaId as string);
}
