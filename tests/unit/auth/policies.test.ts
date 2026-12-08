import { describe, expect, it } from "vitest";

import {
  canManageListing,
  canManageRecords,
  getConversationParticipantRole,
  getGrantAccessStatus,
  hasActiveGrant,
  resolveRecordsManagerSellerProfileId,
} from "@/lib/auth/policies";

describe("authorization policies", () => {
  it("allows only the listing owner to manage a listing", () => {
    expect(canManageListing("barn-a", "barn-a")).toBe(true);
    expect(canManageListing("barn-b", "barn-a")).toBe(false);
    expect(canManageListing(null, "barn-a")).toBe(false);
  });

  it("uses the listing owner for records until a custodian exists", () => {
    expect(resolveRecordsManagerSellerProfileId({ listingSellerProfileId: "barn-a" })).toBe("barn-a");
    expect(
      canManageRecords({ actorSellerProfileId: "barn-a", listingSellerProfileId: "barn-a" })
    ).toBe(true);
  });

  it("uses an explicit records custodian without changing listing ownership", () => {
    const input = {
      listingSellerProfileId: "barn-a",
      recordCustodianSellerProfileId: "barn-b",
    };
    expect(resolveRecordsManagerSellerProfileId(input)).toBe("barn-b");
    expect(canManageRecords({ ...input, actorSellerProfileId: "barn-a" })).toBe(false);
    expect(canManageRecords({ ...input, actorSellerProfileId: "barn-b" })).toBe(true);
  });

  it("distinguishes active, expired, and revoked grants", () => {
    const now = new Date("2026-12-07T12:00:00.000Z");
    const active = { revokedAt: null, expiresAt: new Date("2026-12-08T12:00:00.000Z") };
    const expired = { revokedAt: null, expiresAt: new Date("2026-12-07T12:00:00.000Z") };
    const revoked = { revokedAt: new Date("2026-12-06T12:00:00.000Z"), expiresAt: null };

    expect(getGrantAccessStatus(active, now)).toBe("ACTIVE");
    expect(getGrantAccessStatus(expired, now)).toBe("EXPIRED");
    expect(getGrantAccessStatus(revoked, now)).toBe("REVOKED");
    expect(hasActiveGrant(active, now)).toBe(true);
    expect(hasActiveGrant(expired, now)).toBe(false);
  });

  it("identifies buyer, barn, and unrelated conversation users", () => {
    const conversation = { buyerUserId: "buyer", sellerUserId: "seller" };
    expect(getConversationParticipantRole({ ...conversation, actorUserId: "buyer" })).toBe("BUYER");
    expect(getConversationParticipantRole({ ...conversation, actorUserId: "seller" })).toBe("BARN");
    expect(getConversationParticipantRole({ ...conversation, actorUserId: "other" })).toBeNull();
  });
});
