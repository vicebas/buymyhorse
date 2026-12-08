import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { authOptions } from "@/lib/auth/options";
import prisma from "@/lib/db/prisma";
import { sendRecordCustodyEmail } from "@/lib/email/mailer";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ code: "UNAUTHORIZED", error: "Unauthorized." }, { status: 401 });
  const body = await request.json();
  const recipientEmail = String(body.recipientEmail || "").trim(); const idempotencyKey = String(body.idempotencyKey || "").trim();
  if (body.confirmed !== true || !["PRESERVE", "REVOKE"].includes(body.grantDisposition) || !idempotencyKey) return NextResponse.json({ code: "VALIDATION_ERROR", error: "Transfer confirmation, share choice, and idempotency key are required." }, { status: 400 });
  const existing = await prisma.recordCustodyTransfer.findUnique({ where: { idempotencyKey }, include: { toSeller: { include: { user: true } }, horse: true } });
  if (existing) return NextResponse.json({ transferId: existing.id, horseId: existing.horseId, recipientBarnName: existing.toSeller.displayName, completed: true, idempotentReplay: true });
  const actor = await prisma.sellerProfile.findUnique({ where: { userId: session.user.id }, select: { id: true, displayName: true } });
  const recipientMatches = await prisma.user.findMany({ where: { email: { equals: recipientEmail, mode: "insensitive" } }, include: { sellerProfile: true }, take: 2 });
  if (recipientMatches.length > 1) return NextResponse.json({ code: "CONFLICT", error: "Multiple accounts match that email. Contact support before transferring." }, { status: 409 });
  const recipient = recipientMatches[0];
  if (!actor || !recipient?.sellerProfile || recipient.sellerProfile.adminDisabledAt) return NextResponse.json({ code: "VALIDATION_ERROR", error: "A valid enabled recipient barn is required." }, { status: 400 });
  try {
    const transfer = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Horse" WHERE "id" = ${id} FOR UPDATE`;
      const horse = await tx.horse.findUnique({ where: { id }, include: { _count: { select: { documents: { where: { deletedAt: null } } } } } });
      if (!horse) throw new Error("NOT_FOUND");
      const currentCustodian = horse.recordCustodianSellerProfileId || horse.sellerProfileId;
      if (currentCustodian !== actor.id || currentCustodian !== body.expectedCustodianId) throw new Error("STALE_CUSTODIAN");
      if (recipient.sellerProfile!.id === actor.id) throw new Error("SAME_BARN");
      if (body.grantDisposition === "REVOKE") await tx.accessGrant.updateMany({ where: { horseId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.horse.update({ where: { id }, data: { recordCustodianSellerProfileId: recipient.sellerProfile!.id } });
      const created = await tx.recordCustodyTransfer.create({ data: { horseId: id, fromSellerProfileId: actor.id, toSellerProfileId: recipient.sellerProfile!.id, initiatedByUserId: session.user.id, grantDisposition: body.grantDisposition, activeRecordCount: horse._count.documents, idempotencyKey } });
      await tx.vaultActivityLog.create({ data: { horseId: id, actorUserId: session.user.id, activityType: "RECORD_CUSTODY_TRANSFERRED", metadata: { transferId: created.id, fromSellerProfileId: actor.id, toSellerProfileId: recipient.sellerProfile!.id, grantDisposition: body.grantDisposition } } });
      await tx.notification.create({ data: { userId: recipient.id, type: "RECORD_CUSTODY_RECEIVED", title: `Records custody received for ${horse.name}`, body: `${actor.displayName} transferred management of this horse's records to ${recipient.sellerProfile!.displayName}.`, metadata: { horseId: id, transferId: created.id } } });
      return { ...created, horseName: horse.name };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    let emailWarning: string | null = null;
    if (recipient.email) await sendRecordCustodyEmail({ toEmail: recipient.email, toName: recipient.name || recipient.sellerProfile.displayName, horseName: transfer.horseName, fromBarnName: actor.displayName }).catch(() => { emailWarning = "Custody transferred, but the email notification could not be sent."; });
    return NextResponse.json({ transferId: transfer.id, horseId: id, recipientBarnName: recipient.sellerProfile.displayName, completed: true, emailWarning });
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_FOUND") return NextResponse.json({ code: "NOT_FOUND", error: "Horse not found." }, { status: 404 });
    if (error instanceof Error && ["STALE_CUSTODIAN", "SAME_BARN"].includes(error.message)) return NextResponse.json({ code: "CONFLICT", error: "Records custody changed. Reload before trying again." }, { status: 409 });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const completed = await prisma.recordCustodyTransfer.findUnique({ where: { idempotencyKey }, include: { toSeller: true } });
      if (completed) return NextResponse.json({ transferId: completed.id, horseId: completed.horseId, recipientBarnName: completed.toSeller.displayName, completed: true, idempotentReplay: true });
      return NextResponse.json({ code: "CONFLICT", error: "This transfer request was already processed." }, { status: 409 });
    }
    throw error;
  }
}
