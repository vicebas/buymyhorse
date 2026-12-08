import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";

import { authOptions } from "@/lib/auth/options";
import { canManageRecords } from "@/lib/auth/policies";
import prisma from "@/lib/db/prisma";
import { createPrivatePreviewUrl } from "@/lib/storage/private-assets";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; documentId: string }> }) {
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
  const url = previewKind === "UNSUPPORTED" ? null : await createPrivatePreviewUrl({ key: record.filePath, fileName: record.fileName, contentType: record.mimeType });
  return NextResponse.json({ id: record.id, title: record.title, fileName: record.fileName, mimeType: record.mimeType, fileSizeBytes: record.fileSizeBytes, previewKind, url });
}
