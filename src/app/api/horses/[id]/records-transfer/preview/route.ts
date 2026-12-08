import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth/options";
import prisma from "@/lib/db/prisma";
import { canManageRecords } from "@/lib/auth/policies";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ code: "UNAUTHORIZED", error: "Unauthorized." }, { status: 401 });
  const recipientEmail = String((await request.json()).recipientEmail || "").trim();
  const [actor, horse, recipientMatches] = await Promise.all([
    prisma.sellerProfile.findUnique({ where: { userId: session.user.id }, select: { id: true } }),
    prisma.horse.findUnique({ where: { id }, include: { _count: { select: { documents: { where: { deletedAt: null } } } }, accessGrants: { where: { revokedAt: null }, select: { expiresAt: true } } } }),
    prisma.user.findMany({ where: { email: { equals: recipientEmail, mode: "insensitive" } }, include: { sellerProfile: true }, take: 2 }),
  ]);
  if (recipientMatches.length > 1) return NextResponse.json({ code: "CONFLICT", error: "Multiple accounts match that email. Contact support before transferring." }, { status: 409 });
  const recipient = recipientMatches[0];
  if (!actor || !horse || !canManageRecords({ actorSellerProfileId: actor.id, listingSellerProfileId: horse.sellerProfileId, recordCustodianSellerProfileId: horse.recordCustodianSellerProfileId })) return NextResponse.json({ code: "NOT_FOUND", error: "Horse not found." }, { status: 404 });
  if (!recipient?.sellerProfile || recipient.sellerProfile.adminDisabledAt) return NextResponse.json({ code: "VALIDATION_ERROR", error: "The recipient must have an enabled barn account." }, { status: 400 });
  if (recipient.sellerProfile.id === actor.id) return NextResponse.json({ code: "CONFLICT", error: "Records are already managed by this barn." }, { status: 409 });
  return NextResponse.json({ horseId: horse.id, horseName: horse.name, expectedCustodianId: horse.recordCustodianSellerProfileId || horse.sellerProfileId, recipientEmail: recipient.email, recipientBarnId: recipient.sellerProfile.id, recipientBarnName: recipient.sellerProfile.displayName, activeRecordCount: horse._count.documents, activeShareCount: horse.accessGrants.filter((grant) => !grant.expiresAt || grant.expiresAt > new Date()).length });
}
