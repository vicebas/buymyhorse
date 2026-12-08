export type GrantAccessStatus = "ACTIVE" | "EXPIRED" | "REVOKED";
export type ConversationParticipantRole = "BUYER" | "BARN";

export function canManageListing(
  actorSellerProfileId: string | null | undefined,
  listingSellerProfileId: string
) {
  return Boolean(actorSellerProfileId && actorSellerProfileId === listingSellerProfileId);
}

export function resolveRecordsManagerSellerProfileId({
  listingSellerProfileId,
  recordCustodianSellerProfileId,
}: {
  listingSellerProfileId: string;
  recordCustodianSellerProfileId?: string | null;
}) {
  return recordCustodianSellerProfileId || listingSellerProfileId;
}

export function canManageRecords({
  actorSellerProfileId,
  listingSellerProfileId,
  recordCustodianSellerProfileId,
}: {
  actorSellerProfileId: string | null | undefined;
  listingSellerProfileId: string;
  recordCustodianSellerProfileId?: string | null;
}) {
  return Boolean(
    actorSellerProfileId &&
      actorSellerProfileId ===
        resolveRecordsManagerSellerProfileId({
          listingSellerProfileId,
          recordCustodianSellerProfileId,
        })
  );
}

export function getGrantAccessStatus(
  grant: { revokedAt: Date | null; expiresAt: Date | null },
  now = new Date()
): GrantAccessStatus {
  if (grant.revokedAt) return "REVOKED";
  if (grant.expiresAt && grant.expiresAt <= now) return "EXPIRED";
  return "ACTIVE";
}

export function hasActiveGrant(
  grant: { revokedAt: Date | null; expiresAt: Date | null },
  now = new Date()
) {
  return getGrantAccessStatus(grant, now) === "ACTIVE";
}

export function getConversationParticipantRole({
  actorUserId,
  buyerUserId,
  sellerUserId,
}: {
  actorUserId: string;
  buyerUserId: string;
  sellerUserId: string;
}): ConversationParticipantRole | null {
  if (actorUserId === buyerUserId) return "BUYER";
  if (actorUserId === sellerUserId) return "BARN";
  return null;
}
