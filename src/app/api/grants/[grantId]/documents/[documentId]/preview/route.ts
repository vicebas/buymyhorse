import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";

import { authOptions } from "@/lib/auth/options";
import { hasActiveGrant } from "@/lib/auth/policies";
import prisma from "@/lib/db/prisma";
import { createPrivatePreviewUrl } from "@/lib/storage/private-assets";

export async function GET(_request: Request, { params }: { params: Promise<{ grantId: string; documentId: string }> }) {
  const { grantId, documentId } = await params;
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ code: "UNAUTHORIZED", error: "Unauthorized." }, { status: 401 });
  const grant = await prisma.accessGrant.findFirst({
    where: { id: grantId, buyerId: session.user.id },
    include: { grantedFiles: { where: { horseDocumentId: documentId }, include: { horseDocument: true } } },
  });
  const record = grant?.grantedFiles[0]?.horseDocument;
  if (!grant || !record || record.deletedAt || !hasActiveGrant(grant)) {
    return NextResponse.json({ code: "NOT_FOUND", error: "Record not found." }, { status: 404 });
  }
  const previewKind = record.mimeType === "application/pdf" ? "PDF" : record.mimeType?.startsWith("image/") ? "IMAGE" : record.mimeType?.startsWith("video/") ? "VIDEO" : "UNSUPPORTED";
  const url = previewKind === "UNSUPPORTED" ? null : await createPrivatePreviewUrl({ key: record.filePath, fileName: record.fileName, contentType: record.mimeType });
  return NextResponse.json({ id: record.id, title: record.title, fileName: record.fileName, mimeType: record.mimeType, fileSizeBytes: record.fileSizeBytes, previewKind, url });
}
