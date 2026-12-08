import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";

import { NotificationType } from "@/generated/prisma/client";
import { getHorseWriteBlockError, getSellerWriteBlockError } from "@/lib/admin/moderation";
import { createApiError, type ApiErrorCode } from "@/lib/api/errors";
import { authOptions } from "@/lib/auth/options";
import { canPublishHorseForSeller, validateHorseForPublishing } from "@/lib/billing/entitlements";
import prisma from "@/lib/db/prisma";
import { parseStringList } from "@/lib/horses/listing-options";
import { buildHorseListingMutation, buildHorseListingRelationUpdateWrites, type HorseListingPayload } from "@/lib/horses/upsert-horse-listing";
import { validateUsefNumber } from "@/lib/horses/usef-number";
import { removeHorseMediaFiles } from "@/lib/media/horse-media";
import { parseHorseMediaPlan, selectedMediaIds } from "@/lib/media/horse-media-plan";
import { dispatchHorseNotification } from "@/lib/notifications/dispatch";
import { trackProductEventSafely } from "@/lib/product-events/track";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return apiError("UNAUTHORIZED", "Unauthorized", 401);

  const seller = await prisma.sellerProfile.findUnique({
    where: { userId: session.user.id },
    select: { id: true, adminDisabledAt: true, adminDisableReason: true, displayName: true, slug: true },
  });
  if (!seller) return apiError("NOT_FOUND", "Barn not found", 404);
  const sellerWriteBlocked = getSellerWriteBlockError(seller);
  if (sellerWriteBlocked) return apiError("FORBIDDEN", sellerWriteBlocked, 403);

  const formData = await req.formData();
  const name = String(formData.get("name") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const usef = validateUsefNumber(String(formData.get("usefNumber") || ""));
  if (!name) return apiError("VALIDATION_ERROR", "Name is required.", 400, { name: ["Name is required."] });
  if (!description) return apiError("VALIDATION_ERROR", "Description is required.", 400, { description: ["Description is required."] });
  if (usef.error) return apiError("VALIDATION_ERROR", usef.error, 400, { usefNumber: [usef.error] });

  const ageText = String(formData.get("age") || "").trim();
  const mediaPlan = parseHorseMediaPlan(formData.get("mediaPlan"));
  if (!mediaPlan) return apiError("VALIDATION_ERROR", "A valid media plan is required.", 400);
  const mediaIds = selectedMediaIds(mediaPlan);
  if (new Set(mediaIds).size !== mediaIds.length) return apiError("VALIDATION_ERROR", "The media plan contains duplicate items.", 400);

  const payload: HorseListingPayload = {
    name,
    age: ageText ? Number(ageText) : null,
    height: valueOrNull(formData, "height"),
    location: valueOrNull(formData, "location"),
    description,
    keyDetails: valueOrNull(formData, "keyDetails"),
    isPublished: formData.get("isPublished") === "on",
    image: null,
    breedOptionId: valueOrNull(formData, "breedOptionId"),
    sexOptionId: valueOrNull(formData, "sexOptionId"),
    primaryDisciplineId: valueOrNull(formData, "primaryDisciplineId"),
    pricingVisibilityOptionId: valueOrNull(formData, "pricingVisibilityOptionId"),
    colorOptionId: valueOrNull(formData, "colorOptionId"),
    importStatusOptionId: valueOrNull(formData, "importStatusOptionId"),
    sire: valueOrNull(formData, "sire"),
    dam: valueOrNull(formData, "dam"),
    damSire: valueOrNull(formData, "damSire"),
    sireOptionId: null,
    damOptionId: null,
    damSireOptionId: null,
    saleTypeIds: parseStringList(formData.getAll("saleTypeIds")),
    secondaryDisciplineIds: parseStringList(formData.getAll("secondaryDisciplineIds")),
    bestSuitedForIds: parseStringList(formData.getAll("bestSuitedForIds")),
    currentlyCompetingInIds: parseStringList(formData.getAll("currentlyCompetingInIds")),
    experiencedThroughIds: parseStringList(formData.getAll("experiencedThroughIds")),
    feiPassport: formData.get("feiPassport") === "on",
    equiVaultAvailable: formData.get("equiVaultAvailable") === "on",
    showHighlights: valueOrNull(formData, "showHighlights"),
    usefNumber: usef.value,
  };

  const before = await prisma.horse.findFirst({
    where: { id, sellerProfileId: seller.id },
    include: { sellerProfile: { select: { adminDisabledAt: true, adminDisableReason: true } }, saleTypes: { select: { saleTypeOptionId: true } } },
  });
  if (!before) return apiError("NOT_FOUND", "Horse not found", 404);
  const horseWriteBlocked = getHorseWriteBlockError(before);
  if (horseWriteBlocked) return apiError("FORBIDDEN", horseWriteBlocked, 403);
  if (payload.isPublished && !(await canPublishHorseForSeller({ sellerId: seller.id, excludeHorseId: before.id }))) {
    return apiError("FORBIDDEN", "Your current plan does not include another published horse profile.", 403);
  }

  let removedMedia: Array<{ originalPath: string | null; processedPath: string | null; posterPath: string | null }> = [];
  let replacedPrimary: string | null = null;
  let horse;

  try {
    horse = await prisma.$transaction(async (tx) => {
      await tx.$queryRawUnsafe('SELECT "id" FROM "Horse" WHERE "id" = $1 FOR UPDATE', id);
      const lockedHorse = await tx.horse.findFirst({ where: { id, sellerProfileId: seller.id }, include: { media: true } });
      if (!lockedHorse) throw new UpdateRouteError("NOT_FOUND", "Horse not found", 404);

      const mediaById = new Map(lockedHorse.media.map((item) => [item.id, item]));
      const selectedMedia = mediaIds.map((mediaId) => mediaById.get(mediaId));
      if (selectedMedia.some((item) => !item)) throw new UpdateRouteError("VALIDATION_ERROR", "The media plan contains media that does not belong to this horse.", 400);
      if (selectedMedia.some((item) => item?.status === "PROCESSING" || item?.status === "FAILED")) throw new UpdateRouteError("CONFLICT", "Wait for all media uploads to finish before saving.", 409);

      const legacyPrimaryItems = mediaPlan.filter((item) => item.source === "existing-primary");
      if (legacyPrimaryItems.length > 1 || (legacyPrimaryItems.length === 1 && !lockedHorse.image)) throw new UpdateRouteError("VALIDATION_ERROR", "The media plan contains an invalid existing primary photo.", 400);
      const primaryItems = mediaPlan.filter((item) => item.isPrimary);
      if (primaryItems.length > 1) throw new UpdateRouteError("VALIDATION_ERROR", "Select only one primary photo.", 400);
      const primaryItem = primaryItems[0] ?? null;
      const primaryMedia = primaryItem?.source === "media" && primaryItem.mediaId ? mediaById.get(primaryItem.mediaId) : null;
      if (primaryMedia?.type === "VIDEO") throw new UpdateRouteError("VALIDATION_ERROR", "A video cannot be the primary photo.", 400);

      let image: string | null = null;
      let primaryImageFileSizeBytes: number | null = null;
      if (primaryItem?.source === "existing-primary") {
        image = lockedHorse.image;
        primaryImageFileSizeBytes = lockedHorse.primaryImageFileSizeBytes;
      } else if (primaryMedia) {
        image = primaryMedia.processedPath || primaryMedia.originalPath;
        primaryImageFileSizeBytes = primaryMedia.fileSizeBytes;
      }
      payload.image = image;
      if (payload.isPublished) {
        const validation = validateHorseForPublishing(payload);
        if (!validation.isPublishReady) throw new UpdateRouteError("VALIDATION_ERROR", `Complete the listing before publishing. Missing: ${validation.missing.join(", ")}.`, 400);
      }

      const selectedIdSet = new Set(mediaIds);
      removedMedia = lockedHorse.media.filter((item) => !selectedIdSet.has(item.id)).map((item) => ({ originalPath: item.originalPath, processedPath: item.processedPath, posterPath: item.posterPath }));
      const legacyPrimaryDemoted = mediaPlan.find((item) => item.source === "existing-primary" && !item.isPrimary);
      const imageCount = selectedMedia.filter((item) => item?.type === "IMAGE").length + (legacyPrimaryDemoted ? 1 : 0);
      const primaryCountedInMedia = primaryMedia?.type === "IMAGE" ? 1 : 0;
      if (imageCount - primaryCountedInMedia > 20) throw new UpdateRouteError("QUOTA_EXCEEDED", "A listing can have one primary photo and up to 20 gallery photos.", 409);

      if (removedMedia.length) await tx.horseMedia.deleteMany({ where: { horseId: id, id: { notIn: mediaIds.length ? mediaIds : ["__none__"] } } });
      for (const [sortOrder, item] of mediaPlan.entries()) {
        if (item.source === "media" && item.mediaId) await tx.horseMedia.update({ where: { id: item.mediaId }, data: { sortOrder, status: "READY" } });
      }
      if (legacyPrimaryDemoted && lockedHorse.image) {
        await tx.horseMedia.create({ data: { horseId: id, type: "IMAGE", status: "READY", originalPath: lockedHorse.image, processedPath: lockedHorse.image, posterPath: lockedHorse.image, mimeType: "image/jpeg", fileName: "primary-photo", fileSizeBytes: lockedHorse.primaryImageFileSizeBytes, sortOrder: mediaPlan.indexOf(legacyPrimaryDemoted) } });
      }
      const oldPrimaryRetainedByMedia = selectedMedia.some((item) => item?.processedPath === lockedHorse.image || item?.originalPath === lockedHorse.image);
      if (lockedHorse.image && image !== lockedHorse.image && !legacyPrimaryDemoted && !oldPrimaryRetainedByMedia) replacedPrimary = lockedHorse.image;

      return tx.horse.update({
        where: { id },
        data: { ...buildHorseListingMutation(payload), primaryImageFileSizeBytes, ...buildHorseListingRelationUpdateWrites(payload) },
      });
    });
  } catch (error) {
    if (error instanceof UpdateRouteError) return apiError(error.code, error.message, error.status);
    console.error("Horse update failed", error);
    return apiError("CONFLICT", "The listing could not be saved. Please retry.", 409);
  }

  await Promise.all(removedMedia.map((item) => removeHorseMediaFiles(item).catch(() => undefined)));
  if (replacedPrimary) await removeHorseMediaFiles({ originalPath: replacedPrimary, processedPath: null, posterPath: null }).catch(() => undefined);
  void trackProductEventSafely({ actorUserId: session.user.id, eventType: "HORSE_EDIT", horseId: horse.id });

  const changedFields = significantChanges(before, horse, payload.saleTypeIds);
  if (!before.isPublished && horse.isPublished) {
    dispatchHorseNotification({ type: NotificationType.NEW_HORSE_FROM_FOLLOWED_BARN, sellerProfileId: horse.sellerProfileId, horseId: horse.id, horseName: horse.name, barnName: seller.displayName, barnSlug: seller.slug }).catch(() => undefined);
  } else if (before.isPublished && horse.isPublished && changedFields.length) {
    dispatchHorseNotification({ type: NotificationType.HORSE_UPDATED_FROM_FOLLOWED_BARN, sellerProfileId: horse.sellerProfileId, horseId: horse.id, horseName: horse.name, barnName: seller.displayName, barnSlug: seller.slug, changedFields }).catch(() => undefined);
  }
  return NextResponse.json(horse);
}

function valueOrNull(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim() || null;
}

function apiError(code: ApiErrorCode, error: string, status: number, fieldErrors?: Record<string, string[]>) {
  return NextResponse.json(createApiError(code, error, fieldErrors ? { fieldErrors } : {}), { status });
}

class UpdateRouteError extends Error {
  constructor(readonly code: ApiErrorCode, message: string, readonly status: number) { super(message); }
}

function significantChanges(
  before: { description: string; keyDetails: string | null; name: string; location: string | null; pricingVisibilityOptionId: string | null; primaryDisciplineId: string | null; saleTypes: Array<{ saleTypeOptionId: string }> },
  after: { description: string; keyDetails: string | null; name: string; location: string | null; pricingVisibilityOptionId: string | null; primaryDisciplineId: string | null },
  saleTypeIds: string[],
) {
  const fields = ["description", "keyDetails", "name", "location", "pricingVisibilityOptionId", "primaryDisciplineId"] as const;
  const changed: string[] = fields.filter((field) => String(before[field] ?? "") !== String(after[field] ?? ""));
  const previous = new Set(before.saleTypes.map((item) => item.saleTypeOptionId));
  const next = new Set(saleTypeIds);
  if (previous.size !== next.size || [...previous].some((item) => !next.has(item))) changed.push("sale type");
  return changed;
}
