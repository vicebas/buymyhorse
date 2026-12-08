import { randomUUID } from "node:crypto";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";

import prisma from "@/lib/db/prisma";
import { getHorseWriteBlockError, getSellerWriteBlockError } from "@/lib/admin/moderation";
import { createApiError } from "@/lib/api/errors";
import { authOptions } from "@/lib/auth/options";
import { processHorseMediaUpload, removeHorseMediaFiles } from "@/lib/media/horse-media";
import { calculateListingMediaBytes, detectListingMedia, validateDetectedListingMedia } from "@/lib/media/listing-media-validation";
import { trackProductEventSafely } from "@/lib/product-events/track";
import { UPLOAD_LIMITS } from "@/lib/uploads/limits";

export const runtime = "nodejs";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json(createApiError("UNAUTHORIZED", "Unauthorized"), { status: 401 });

  const seller = await prisma.sellerProfile.findUnique({
    where: { userId: session.user.id },
    select: { id: true, adminDisabledAt: true, adminDisableReason: true },
  });
  if (!seller) return NextResponse.json(createApiError("NOT_FOUND", "Barn not found"), { status: 404 });
  const sellerWriteBlocked = getSellerWriteBlockError(seller);
  if (sellerWriteBlocked) return NextResponse.json(createApiError("FORBIDDEN", sellerWriteBlocked), { status: 403 });

  const formData = await req.formData();
  const entries = formData.getAll("media").filter((value): value is File => value instanceof File);
  if (entries.length !== 1 || entries[0].size === 0) {
    return NextResponse.json(createApiError("VALIDATION_ERROR", "Upload exactly one non-empty media file."), { status: 400 });
  }

  const file = entries[0];
  const detected = detectListingMedia(new Uint8Array(await file.arrayBuffer()));
  if (!detected) {
    return NextResponse.json(createApiError("UNSUPPORTED_MEDIA_TYPE", "Use JPEG, PNG, WebP, MP4, MOV, or WebM media."), { status: 415 });
  }
  const fileError = validateDetectedListingMedia(detected, file.size);
  if (fileError) return NextResponse.json(createApiError("VALIDATION_ERROR", fileError), { status: 400 });

  let reservationId: string;
  try {
    reservationId = await prisma.$transaction(async (tx) => {
      await tx.$queryRawUnsafe('SELECT "id" FROM "Horse" WHERE "id" = $1 FOR UPDATE', id);
      const horse = await tx.horse.findFirst({
        where: { id, sellerProfileId: seller.id },
        include: { sellerProfile: { select: { adminDisabledAt: true, adminDisableReason: true } }, media: true },
      });
      if (!horse) throw new MediaRouteError("NOT_FOUND", "Horse not found", 404);
      const horseWriteBlocked = getHorseWriteBlockError(horse);
      if (horseWriteBlocked) throw new MediaRouteError("FORBIDDEN", horseWriteBlocked, 403);

      const primaryRepresentedByMedia = horse.media.some((item) => item.processedPath === horse.image || item.originalPath === horse.image);
      const currentBytes = calculateListingMediaBytes(
        horse.media,
        horse.image ? { representedByMedia: primaryRepresentedByMedia, fileSizeBytes: horse.primaryImageFileSizeBytes } : null,
      );
      if (currentBytes + file.size > UPLOAD_LIMITS.listingMedia.aggregateMaxBytes) {
        throw new MediaRouteError("QUOTA_EXCEEDED", "This horse has reached the 2 GB listing-media quota.", 409);
      }

      if (detected.type === "IMAGE") {
        const uniqueImageCount = horse.media.filter((item) => item.type === "IMAGE").length + (horse.image && !primaryRepresentedByMedia ? 1 : 0);
        if (uniqueImageCount + 1 > UPLOAD_LIMITS.listingMedia.galleryPhotoMaxCount + 1) {
          throw new MediaRouteError("QUOTA_EXCEEDED", "A listing can have one primary photo and up to 20 gallery photos.", 409);
        }
      }

      const maxOrder = horse.media.reduce((maximum, item) => Math.max(maximum, item.sortOrder), -1);
      const reservation = await tx.horseMedia.create({
        data: {
          horseId: horse.id,
          type: detected.type,
          status: "PROCESSING",
          originalPath: `pending:${randomUUID()}`,
          mimeType: detected.mimeType,
          fileName: file.name,
          fileSizeBytes: file.size,
          sortOrder: maxOrder + 1,
        },
      });
      return reservation.id;
    });
  } catch (error) {
    if (error instanceof MediaRouteError) return NextResponse.json(createApiError(error.code, error.message), { status: error.status });
    return NextResponse.json(createApiError("STORAGE_ERROR", "Could not reserve media storage.", { retryable: true }), { status: 500 });
  }

  let processed: Awaited<ReturnType<typeof processHorseMediaUpload>> | null = null;
  try {
    processed = await processHorseMediaUpload({ horseId: id, file });
    const media = await prisma.horseMedia.update({
      where: { id: reservationId },
      data: {
        type: processed.type,
        status: "PENDING_UPLOAD",
        originalPath: processed.originalPath,
        processedPath: processed.processedPath,
        posterPath: processed.posterPath,
        mimeType: processed.mimeType,
        fileName: processed.fileName,
        fileSizeBytes: processed.fileSizeBytes,
      },
    });

    void trackProductEventSafely({
      actorUserId: session.user.id,
      eventType: "GALLERY_UPLOAD",
      horseId: id,
      horseMediaId: media.id,
      metadata: { mediaType: media.type },
    });

    return NextResponse.json({ media: { ...media, status: "STAGED" } });
  } catch (error) {
    await prisma.horseMedia.delete({ where: { id: reservationId } }).catch(() => undefined);
    if (processed) await removeHorseMediaFiles(processed).catch(() => undefined);
    return NextResponse.json(createApiError("STORAGE_ERROR", error instanceof Error ? error.message : "Could not process upload.", { retryable: true }), { status: 500 });
  }
}

class MediaRouteError extends Error {
  constructor(
    readonly code: "NOT_FOUND" | "FORBIDDEN" | "QUOTA_EXCEEDED",
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
