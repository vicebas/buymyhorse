import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";

import { authOptions } from "@/lib/auth/options";
import { canManageRecords } from "@/lib/auth/policies";
import prisma from "@/lib/db/prisma";
import { buildInlineContentDisposition } from "@/lib/storage/s3";
import { createPrivatePreviewUrl, readPrivateAsset } from "@/lib/storage/private-assets";

export async function GET(request: Request, { params }: { params: Promise<{ id: string; documentId: string }> }) {
  const { id, documentId } = await params;
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ code: "UNAUTHORIZED", error: "Unauthorized." }, { status: 401 });

  const [seller, record] = await Promise.all([
    prisma.sellerProfile.findUnique({ where: { userId: session.user.id }, select: { id: true } }),
    prisma.horseDocument.findFirst({
      where: { id: documentId, horseId: id, deletedAt: null },
      include: { horse: { select: { sellerProfileId: true, recordCustodianSellerProfileId: true } } },
    }),
  ]);
  if (!record || !seller || !canManageRecords({ actorSellerProfileId: seller.id, listingSellerProfileId: record.horse.sellerProfileId, recordCustodianSellerProfileId: record.horse.recordCustodianSellerProfileId })) {
    return NextResponse.json({ code: "NOT_FOUND", error: "Record not found." }, { status: 404 });
  }
  const previewKind = record.mimeType === "application/pdf" ? "PDF" : record.mimeType?.startsWith("image/") ? "IMAGE" : record.mimeType?.startsWith("video/") ? "VIDEO" : "UNSUPPORTED";
  const requestUrl = new URL(request.url);
  if (requestUrl.searchParams.get("content") === "1") {
    if (previewKind === "UNSUPPORTED") {
      return NextResponse.json({ code: "UNSUPPORTED_MEDIA_TYPE", error: "Preview unavailable." }, { status: 415 });
    }
    try {
      const bytes = await readPrivateAsset(record.filePath);
      return new NextResponse(new Uint8Array(bytes), {
        headers: {
          "Content-Type": record.mimeType || "application/octet-stream",
          "Content-Disposition": buildInlineContentDisposition(record.fileName),
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch {
      return NextResponse.json({ code: "STORAGE_ERROR", error: "Preview could not be loaded.", retryable: true }, { status: 502 });
    }
  }
  const url = previewKind === "UNSUPPORTED"
    ? null
    : previewKind === "PDF"
      ? `${requestUrl.pathname}?content=1`
      : await createPrivatePreviewUrl({ key: record.filePath, fileName: record.fileName, contentType: record.mimeType });
  return NextResponse.json({ id: record.id, title: record.title, fileName: record.fileName, mimeType: record.mimeType, fileSizeBytes: record.fileSizeBytes, previewKind, url });
}
