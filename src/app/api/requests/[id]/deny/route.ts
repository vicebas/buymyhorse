import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";

import prisma from "@/lib/db/prisma";
import { authOptions } from "@/lib/auth/options";
import { canManageRecords } from "@/lib/auth/policies";

interface RouteContext {
  params: Promise<{
    id: string;
  }>;
}

type DenyBody = {
  note?: string;
};

export async function POST(req: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const seller = await prisma.sellerProfile.findUnique({
      where: {
        userId: session.user.id,
      },
      select: {
        id: true,
      },
    });

    if (!seller) {
      return NextResponse.json({ error: "Seller profile not found." }, { status: 404 });
    }

    const body = (await req.json()) as DenyBody;
    const note = body.note?.trim() || null;

    const accessRequest = await prisma.accessRequest.findUnique({
      where: {
        id,
      },
      include: {
        horse: {
          select: {
            id: true,
            sellerProfileId: true,
            recordCustodianSellerProfileId: true,
          },
        },
      },
    });

    if (!accessRequest) {
      return NextResponse.json({ error: "Request not found." }, { status: 404 });
    }

    if (!canManageRecords({ actorSellerProfileId: seller.id, listingSellerProfileId: accessRequest.horse.sellerProfileId, recordCustodianSellerProfileId: accessRequest.horse.recordCustodianSellerProfileId })) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 403 });
    }

    if (accessRequest.status !== "PENDING") {
      return NextResponse.json(
        { error: "Only pending requests can be denied." },
        { status: 400 }
      );
    }

    const updatedRequest = await prisma.$transaction(async (tx) => {
      const deniedRequest = await tx.accessRequest.update({
        where: {
          id: accessRequest.id,
        },
        data: {
          status: "DENIED",
          decisionNote: note,
        },
      });

      await tx.vaultActivityLog.create({
        data: {
          horseId: accessRequest.horseId,
          accessRequestId: accessRequest.id,
          actorUserId: session.user.id,
          activityType: "ACCESS_REQUEST_DENIED",
          metadata: {
            note,
          },
        },
      });

      return deniedRequest;
    });

    return NextResponse.json(updatedRequest);
  } catch (error) {
    console.error("Access request denial failed:", error);
    return NextResponse.json(
      { error: "Unable to deny access request right now." },
      { status: 500 }
    );
  }
}
