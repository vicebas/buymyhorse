import { describe, expect, it } from "vitest";

import { getAggregateBytes, isWithinByteLimit, UPLOAD_LIMITS } from "@/lib/uploads/limits";

describe("upload limits", () => {
  it("locks the approved listing, message, and record limits", () => {
    expect(UPLOAD_LIMITS.listingMedia).toEqual({
      photoMaxBytes: 10 * 1024 * 1024,
      videoMaxBytes: 250 * 1024 * 1024,
      aggregateMaxBytes: 2 * 1024 * 1024 * 1024,
      galleryPhotoMaxCount: 20,
    });
    expect(UPLOAD_LIMITS.messageAttachments).toMatchObject({
      imageMaxBytes: 10 * 1024 * 1024,
      videoMaxBytes: 75 * 1024 * 1024,
      aggregateMaxBytes: 100 * 1024 * 1024,
      maxFileCount: 4,
    });
    expect(UPLOAD_LIMITS.records).toEqual({
      fileMaxBytes: 100 * 1024 * 1024,
      batchMaxBytes: 250 * 1024 * 1024,
      maxFileCount: 10,
    });
  });

  it("accepts the exact byte boundary and rejects invalid or excessive sizes", () => {
    const maximum = UPLOAD_LIMITS.records.fileMaxBytes;
    expect(isWithinByteLimit(maximum, maximum)).toBe(true);
    expect(isWithinByteLimit(maximum + 1, maximum)).toBe(false);
    expect(isWithinByteLimit(-1, maximum)).toBe(false);
    expect(isWithinByteLimit(Number.NaN, maximum)).toBe(false);
  });

  it("totals batch sizes without changing the source list", () => {
    const sizes = [10, 20, 30] as const;
    expect(getAggregateBytes(sizes)).toBe(60);
    expect(sizes).toEqual([10, 20, 30]);
  });
});
