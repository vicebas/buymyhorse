import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth/options";
import prisma from "@/lib/db/prisma";
import { createPrivatePreviewUrl } from "@/lib/storage/private-assets";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; attachmentId: string }> }) {
  const { id, attachmentId } = await params;
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const attachment = await prisma.horseMessageAttachment.findFirst({
    where: { id: attachmentId, message: { conversationId: id, conversation: { OR: [{ buyerId: session.user.id }, { sellerProfile: { userId: session.user.id } }] } } },
  });
  if (!attachment) return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
  const url = await createPrivatePreviewUrl({ key: attachment.storageKey, fileName: attachment.fileName, contentType: attachment.mimeType });
  return NextResponse.redirect(url);
}
