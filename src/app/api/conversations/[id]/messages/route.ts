import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";

import prisma from "@/lib/db/prisma";
import { authOptions } from "@/lib/auth/options";
import {
  markBuyerConversationRead,
  markSellerConversationRead,
} from "@/lib/notifications/seller";
import { deletePrivateAsset, uploadPrivateAsset } from "@/lib/storage/private-assets";
import { detectMessageAttachment } from "@/lib/uploads/private-media";
import { UPLOAD_LIMITS } from "@/lib/uploads/limits";
import { dispatchMessageNotification } from "@/lib/notifications/dispatch";

async function loadConversationForParticipant(id: string, userId: string) {
  const conversation = await prisma.horseConversation.findUnique({
    where: {
      id,
    },
    include: {
      horse: {
        select: {
          id: true,
          name: true,
        },
      },
      sellerProfile: {
        select: {
          id: true,
          displayName: true,
          userId: true,
        },
      },
      buyer: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      messages: {
        orderBy: {
          createdAt: "asc",
        },
        include: {
          attachments: true,
          sender: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      },
    },
  });

  if (!conversation) {
    return null;
  }

  const isBuyer = conversation.buyer.id === userId;
  const isSeller = conversation.sellerProfile.userId === userId;

  if (!isBuyer && !isSeller) {
    return null;
  }

  return {
    conversation,
    isBuyer,
    isSeller,
  };
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await loadConversationForParticipant(id, session.user.id);

  if (!result) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }

  if (result.isSeller) {
    await markSellerConversationRead(result.conversation.id, result.conversation.sellerId);
  } else {
    await markBuyerConversationRead(result.conversation.id, result.conversation.buyerId);
  }

  return NextResponse.json({
    conversationId: result.conversation.id,
    roleInConversation: result.isSeller ? "seller" : "buyer",
    horseId: result.conversation.horse.id,
    horseName: result.conversation.horse.name,
    counterpartLabel: result.isSeller ? "Participant" : "Barn",
    counterpartName: result.isSeller
      ? result.conversation.buyer.name || result.conversation.buyer.email
      : result.conversation.sellerProfile.displayName,
    helperText: result.isSeller
      ? "This conversation is about one of your horses."
      : `You contacted ${result.conversation.sellerProfile.displayName} about this horse.`,
    messages: result.conversation.messages.map((message) => ({
      ...message,
      senderDisplayName: message.sender.id === result.conversation.sellerProfile.userId
        ? result.conversation.sellerProfile.displayName
        : message.sender.name || message.sender.email || "HorseRoster member",
      attachments: message.attachments.map((attachment) => ({
        ...attachment,
        previewUrl: `/api/conversations/${result.conversation.id}/attachments/${attachment.id}/preview`,
      })),
    })),
  });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await loadConversationForParticipant(id, session.user.id);

  if (!result) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }

  const formData = await req.formData();
  const body = String(formData.get("body") || "").trim();
  const files = formData.getAll("attachments").filter((value): value is File => value instanceof File && value.size > 0);
  if (!body && files.length === 0) return NextResponse.json({ code: "VALIDATION_ERROR", error: "Add a message or attachment." }, { status: 400 });
  if (files.length > UPLOAD_LIMITS.messageAttachments.maxFileCount) return NextResponse.json({ code: "VALIDATION_ERROR", error: "A message can include up to four attachments." }, { status: 400 });
  if (files.reduce((total, file) => total + file.size, 0) > UPLOAD_LIMITS.messageAttachments.aggregateMaxBytes) return NextResponse.json({ code: "QUOTA_EXCEEDED", error: "Message attachments cannot exceed 100 MB total." }, { status: 413 });

  // If the sender is the buyer, check whether the seller has blocked this buyer
  if (result.isBuyer) {
    const block = await prisma.sellerContactControl.findUnique({
      where: {
        sellerProfileId_targetUserId: {
          sellerProfileId: result.conversation.sellerId,
          targetUserId: session.user.id,
        },
      },
    });

    if (block?.isBlocked) {
      return NextResponse.json({ error: "You are blocked from messaging this seller." }, { status: 403 });
    }
  }

  const uploaded: Array<{ storageKey: string; fileName: string; mimeType: string; fileSizeBytes: number; type: "IMAGE" | "VIDEO" }> = [];
  try {
    for (const file of files) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const detected = detectMessageAttachment(buffer);
      if (!detected) throw new Error("UNSUPPORTED_ATTACHMENT");
      const limit = detected.type === "IMAGE" ? UPLOAD_LIMITS.messageAttachments.imageMaxBytes : UPLOAD_LIMITS.messageAttachments.videoMaxBytes;
      if (file.size > limit) throw new Error("ATTACHMENT_TOO_LARGE");
      const storageKey = `conversations/${result.conversation.id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      await uploadPrivateAsset({ key: storageKey, body: buffer, contentType: detected.mimeType });
      uploaded.push({ storageKey, fileName: file.name, mimeType: detected.mimeType, fileSizeBytes: file.size, type: detected.type });
    }
    const message = await prisma.horseMessage.create({
      data: {
        conversationId: result.conversation.id,
        senderUserId: session.user.id,
        body: body || null,
        messageType: "TEXT",
        attachments: { create: uploaded },
      },
      include: { sender: { select: { id: true, name: true, email: true } }, attachments: true },
    });

    await prisma.horseConversation.update({
    where: {
      id: result.conversation.id,
    },
    data:
      result.isBuyer
        ? { buyerLastReadAt: new Date() }
        : { sellerLastReadAt: new Date() },
    });
    const recipient = result.isBuyer
      ? { id: result.conversation.sellerProfile.userId, name: result.conversation.sellerProfile.displayName }
      : { id: result.conversation.buyer.id, name: result.conversation.buyer.name };
    const recipientUser = await prisma.user.findUnique({ where: { id: recipient.id }, select: { email: true } });
    void dispatchMessageNotification({
      conversationId: result.conversation.id,
      recipientUserId: recipient.id,
      recipientEmail: recipientUser?.email || null,
      recipientName: recipient.name,
      senderName: result.isSeller ? result.conversation.sellerProfile.displayName : message.sender.name || message.sender.email || "A HorseRoster member",
      horseName: result.conversation.horse.name,
      horseId: result.conversation.horse.id,
      isSellerRecipient: result.isBuyer,
    }).catch(() => undefined);
    return NextResponse.json({
      ...message,
      senderDisplayName: result.isSeller ? result.conversation.sellerProfile.displayName : message.sender.name || message.sender.email || "HorseRoster member",
      attachments: message.attachments.map((attachment) => ({ ...attachment, previewUrl: `/api/conversations/${id}/attachments/${attachment.id}/preview` })),
    });
  } catch (error) {
    await Promise.all(uploaded.map((item) => deletePrivateAsset(item.storageKey).catch(() => undefined)));
    if (error instanceof Error && error.message === "UNSUPPORTED_ATTACHMENT") return NextResponse.json({ code: "UNSUPPORTED_MEDIA_TYPE", error: "Only JPEG, PNG, WebP, MP4, and WebM attachments are supported." }, { status: 415 });
    if (error instanceof Error && error.message === "ATTACHMENT_TOO_LARGE") return NextResponse.json({ code: "QUOTA_EXCEEDED", error: "An attachment exceeds its size limit." }, { status: 413 });
    throw error;
  }
}
