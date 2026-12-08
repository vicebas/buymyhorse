import { randomUUID } from "node:crypto";

import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";

import { createApiError } from "@/lib/api/errors";
import { getHorseWriteBlockError, getSellerWriteBlockError } from "@/lib/admin/moderation";
import { authOptions } from "@/lib/auth/options";
import { canManageRecords } from "@/lib/auth/policies";
import prisma from "@/lib/db/prisma";
import { deletePrivateAsset, uploadPrivateAsset } from "@/lib/storage/private-assets";
import { UPLOAD_LIMITS } from "@/lib/uploads/limits";
import { detectPrivateFile } from "@/lib/uploads/private-media";

interface RouteContext {
  params: Promise<{
    id: string;
    documentId: string;
  }>;
}

function safeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export async function POST(req: Request, { params }: RouteContext) {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user?.id) {
      return NextResponse.json(createApiError("UNAUTHORIZED", "Unauthorized."), { status: 401 });
    }

    const { id: horseId, documentId } = await params;
    const seller = await prisma.sellerProfile.findUnique({
      where: { userId: session.user.id },
      select: { id: true, adminDisabledAt: true, adminDisableReason: true },
    });

    if (!seller) {
      return NextResponse.json(createApiError("NOT_FOUND", "Seller profile not found."), { status: 404 });
    }

    const sellerWriteBlocked = getSellerWriteBlockError(seller);
    if (sellerWriteBlocked) {
      return NextResponse.json(createApiError("FORBIDDEN", sellerWriteBlocked), { status: 403 });
    }

    const horse = await prisma.horse.findUnique({
      where: { id: horseId },
      select: {
        id: true,
        sellerProfileId: true,
        recordCustodianSellerProfileId: true,
        adminDisabledAt: true,
        adminDisableReason: true,
        sellerProfile: {
          select: { adminDisabledAt: true, adminDisableReason: true },
        },
        documents: {
          where: { id: documentId, deletedAt: null },
          select: {
            id: true,
            title: true,
            category: true,
            filePath: true,
            fileName: true,
            mimeType: true,
            fileSizeBytes: true,
          },
        },
      },
    });

    if (!horse) {
      return NextResponse.json(createApiError("NOT_FOUND", "Horse not found."), { status: 404 });
    }

    if (
      !canManageRecords({
        actorSellerProfileId: seller.id,
        listingSellerProfileId: horse.sellerProfileId,
        recordCustodianSellerProfileId: horse.recordCustodianSellerProfileId,
      })
    ) {
      return NextResponse.json(createApiError("NOT_FOUND", "Record not found."), { status: 404 });
    }

    const horseWriteBlocked = getHorseWriteBlockError(horse);
    if (horseWriteBlocked) {
      return NextResponse.json(createApiError("FORBIDDEN", horseWriteBlocked), { status: 403 });
    }

    const document = horse.documents[0];
    if (!document) {
      return NextResponse.json(createApiError("NOT_FOUND", "Record not found."), { status: 404 });
    }

    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(createApiError("VALIDATION_ERROR", "A replacement file is required."), {
        status: 400,
      });
    }
    if (file.size === 0) {
      return NextResponse.json(createApiError("VALIDATION_ERROR", "The replacement file is empty."), {
        status: 400,
      });
    }
    if (file.size > UPLOAD_LIMITS.records.fileMaxBytes) {
      return NextResponse.json(createApiError("QUOTA_EXCEEDED", "Records must be 100 MB or smaller."), {
        status: 413,
      });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const detected = detectPrivateFile(buffer);
    if (!detected) {
      return NextResponse.json(
        createApiError("UNSUPPORTED_MEDIA_TYPE", "The replacement is not a supported record file."),
        { status: 415 }
      );
    }

    const storageKey = `horses/documents/${horse.id}/${Date.now()}-${randomUUID()}-${safeFileName(file.name)}`;
    await uploadPrivateAsset({ key: storageKey, body: buffer, contentType: detected.mimeType });

    let updatedDocument;
    try {
      updatedDocument = await prisma.$transaction(async (tx) => {
        const updated = await tx.horseDocument.update({
          where: { id: document.id },
          data: {
            filePath: storageKey,
            fileName: file.name,
            mimeType: detected.mimeType,
            fileSizeBytes: file.size,
            uploadedByUserId: session.user.id,
          },
          select: {
            id: true,
            title: true,
            category: true,
            fileName: true,
            mimeType: true,
            fileSizeBytes: true,
            updatedAt: true,
          },
        });

        await tx.vaultActivityLog.create({
          data: {
            horseId: horse.id,
            horseDocumentId: document.id,
            actorUserId: session.user.id,
            activityType: "DOCUMENT_FILE_REPLACED",
            metadata: {
              previousFileName: document.fileName,
              previousMimeType: document.mimeType,
              previousFileSizeBytes: document.fileSizeBytes,
              nextFileName: file.name,
              nextMimeType: detected.mimeType,
              nextFileSizeBytes: file.size,
            },
          },
        });

        return updated;
      });
    } catch (error) {
      await deletePrivateAsset(storageKey).catch((cleanupError) => {
        console.error("Replacement record cleanup failed:", cleanupError);
      });
      throw error;
    }

    await deletePrivateAsset(document.filePath).catch((cleanupError) => {
      console.error("Previous record file cleanup failed:", {
        documentId: document.id,
        storageKey: document.filePath,
        error: cleanupError,
      });
    });

    return NextResponse.json(updatedDocument);
  } catch (error) {
    console.error("Record file replacement failed:", error);
    return NextResponse.json(
      createApiError("STORAGE_ERROR", "Unable to replace the record file right now.", { retryable: true }),
      { status: 500 }
    );
  }
}
