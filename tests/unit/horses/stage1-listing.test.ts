import { describe, expect, it } from "vitest";

import { validateHorseForPublishing } from "@/lib/billing/entitlements";
import { buildHorseListingRelationUpdateWrites, type HorseListingPayload } from "@/lib/horses/upsert-horse-listing";
import { validateUsefNumber } from "@/lib/horses/usef-number";
import { calculateListingMediaBytes, detectListingMedia, getConservativeMediaSize, validateDetectedListingMedia } from "@/lib/media/listing-media-validation";
import { enqueueHorseVideoProcessing } from "@/lib/media/horse-media";
import { parseHorseMediaPlan } from "@/lib/media/horse-media-plan";
import { UPLOAD_LIMITS } from "@/lib/uploads/limits";

describe("Stage 1 listing rules", () => {
  it("requires only the locked core fields for publication", () => {
    const complete = { name: "Scout", description: "A kind horse", image: "horse.webp", breedOptionId: "breed", sexOptionId: "sex", primaryDisciplineId: "discipline", pricingVisibilityOptionId: "price", age: 8, height: "16.2", location: "Ocala" };
    expect(validateHorseForPublishing(complete)).toMatchObject({ isPublishReady: true, missing: [] });
    expect(validateHorseForPublishing({ ...complete, description: "  ", breedOptionId: null }).missing).toEqual(["description", "breed"]);
  });

  it("preserves leading zeroes and rejects long or controlled USEF values", () => {
    expect(validateUsefNumber(" 001234 ")).toEqual({ value: "001234", error: null });
    expect(validateUsefNumber("a".repeat(33)).error).toContain("32");
    expect(validateUsefNumber("123\u0007").error).toContain("control");
    expect(validateUsefNumber("123\u200b").error).toContain("control");
  });

  it("detects supported signatures rather than trusting names", () => {
    expect(detectListingMedia(Uint8Array.from([0xff, 0xd8, 0xff]))?.mimeType).toBe("image/jpeg");
    expect(detectListingMedia(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]))?.mimeType).toBe("image/png");
    expect(detectListingMedia(new TextEncoder().encode("RIFFxxxxWEBP"))?.mimeType).toBe("image/webp");
    expect(detectListingMedia(Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3]))?.mimeType).toBe("video/webm");
    expect(detectListingMedia(new TextEncoder().encode("xxxxftypqt  "))?.mimeType).toBe("video/quicktime");
    expect(detectListingMedia(new TextEncoder().encode("not-media"))).toBeNull();
  });

  it("enforces media boundaries and conservative legacy quota values", () => {
    const jpeg = detectListingMedia(Uint8Array.from([0xff, 0xd8, 0xff]))!;
    expect(validateDetectedListingMedia(jpeg, UPLOAD_LIMITS.listingMedia.photoMaxBytes)).toBeNull();
    expect(validateDetectedListingMedia(jpeg, UPLOAD_LIMITS.listingMedia.photoMaxBytes + 1)).toContain("10 MB");
    expect(getConservativeMediaSize("VIDEO", null)).toBe(UPLOAD_LIMITS.listingMedia.videoMaxBytes);
    expect(calculateListingMediaBytes([{ type: "VIDEO", fileSizeBytes: null }], { representedByMedia: false, fileSizeBytes: null })).toBe(UPLOAD_LIMITS.listingMedia.videoMaxBytes + UPLOAD_LIMITS.listingMedia.photoMaxBytes);
  });

  it("does not rewrite historical Horse Type selections", () => {
    const payload = { saleTypeIds: [], secondaryDisciplineIds: [], bestSuitedForIds: [], currentlyCompetingInIds: [], experiencedThroughIds: [] } as unknown as HorseListingPayload;
    expect(buildHorseListingRelationUpdateWrites(payload)).not.toHaveProperty("horseTypes");
  });

  it("serializes video processing across simultaneous requests", async () => {
    let active = 0;
    let maximumActive = 0;
    const work = () => enqueueHorseVideoProcessing(async () => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
    });
    await Promise.all([work(), work(), work()]);
    expect(maximumActive).toBe(1);
  });

  it("rejects malformed or unowned-shaped media plans", () => {
    expect(parseHorseMediaPlan("not-json")).toBeNull();
    expect(parseHorseMediaPlan(JSON.stringify([{ id: "x", source: "media", isPrimary: true }]))).toBeNull();
    expect(parseHorseMediaPlan(JSON.stringify([{ id: "x", source: "media", mediaId: "media-1", isPrimary: true }]))).toHaveLength(1);
  });
});
