import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";

import prisma from "@/lib/db/prisma";
import { getSellerWriteBlockError } from "@/lib/admin/moderation";
import { authOptions } from "@/lib/auth/options";
import { createApiError } from "@/lib/api/errors";
import { createHorseEquiTag } from "@/lib/equitag/service";
import { buildHorseListingMutation, buildHorseListingRelationWrites } from "@/lib/horses/upsert-horse-listing";
import { parseStringList } from "@/lib/horses/listing-options";
import { deletePublicAsset } from "@/lib/storage/public-assets";
import { trackProductEventSafely } from "@/lib/product-events/track";
import { validateUsefNumber } from "@/lib/horses/usef-number";

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return NextResponse.json(createApiError("UNAUTHORIZED", "Unauthorized"), { status: 401 });
  }

  const seller = await prisma.sellerProfile.findUnique({
    where: { userId: session.user.id },
    select: {
      id: true,
      adminDisabledAt: true,
      adminDisableReason: true,
      displayName: true,
      slug: true,
    },
  });

  if (!seller) {
    return NextResponse.json(createApiError("NOT_FOUND", "Barn not found"), { status: 404 });
  }

  const sellerWriteBlocked = getSellerWriteBlockError(seller);

  if (sellerWriteBlocked) {
    return NextResponse.json(createApiError("FORBIDDEN", sellerWriteBlocked), { status: 403 });
  }

  const formData = await req.formData();

  const name = String(formData.get("name") || "").trim();
  const age = String(formData.get("age") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const height = String(formData.get("height") || "").trim();
  const location = String(formData.get("location") || "").trim();
  const keyDetails = String(formData.get("keyDetails") || "").trim();
  const breedOptionId = String(formData.get("breedOptionId") || "").trim() || null;
  const sexOptionId = String(formData.get("sexOptionId") || "").trim() || null;
  const primaryDisciplineId = String(formData.get("primaryDisciplineId") || "").trim() || null;
  const pricingVisibilityOptionId = String(formData.get("pricingVisibilityOptionId") || "").trim() || null;
  const colorOptionId = String(formData.get("colorOptionId") || "").trim() || null;
  const importStatusOptionId = String(formData.get("importStatusOptionId") || "").trim() || null;
  const sire = String(formData.get("sire") || "").trim() || null;
  const dam = String(formData.get("dam") || "").trim() || null;
  const damSire = String(formData.get("damSire") || "").trim() || null;
  const saleTypeIds = parseStringList(formData.getAll("saleTypeIds"));
  const secondaryDisciplineIds = parseStringList(formData.getAll("secondaryDisciplineIds"));
  const bestSuitedForIds = parseStringList(formData.getAll("bestSuitedForIds"));
  const currentlyCompetingInIds = parseStringList(formData.getAll("currentlyCompetingInIds"));
  const experiencedThroughIds = parseStringList(formData.getAll("experiencedThroughIds"));
  const feiPassport = formData.get("feiPassport") === "on";
  const equiVaultAvailable = formData.get("equiVaultAvailable") === "on";
  const showHighlights = String(formData.get("showHighlights") || "").trim();
  const usef = validateUsefNumber(String(formData.get("usefNumber") || ""));

  if (!name) {
    return NextResponse.json(createApiError("VALIDATION_ERROR", "Name is required", { fieldErrors: { name: ["Name is required."] } }), { status: 400 });
  }
  if (!description) {
    return NextResponse.json(createApiError("VALIDATION_ERROR", "Description is required", { fieldErrors: { description: ["Description is required."] } }), { status: 400 });
  }
  if (usef.error) return NextResponse.json(createApiError("VALIDATION_ERROR", usef.error, { fieldErrors: { usefNumber: [usef.error] } }), { status: 400 });

  const horse = await prisma.horse.create({
    data: {
      sellerProfileId: seller.id,
      recordCustodianSellerProfileId: seller.id,
      ...buildHorseListingMutation({
        name,
        age: age ? Number(age) : null,
        height: height || null,
        location: location || null,
        description,
        keyDetails: keyDetails || null,
        isPublished: false,
        image: null,
        breedOptionId,
        sexOptionId,
        primaryDisciplineId,
        pricingVisibilityOptionId,
        colorOptionId,
        importStatusOptionId,
        sire,
        dam,
        damSire,
        sireOptionId: null,
        damOptionId: null,
        damSireOptionId: null,
        saleTypeIds,
        secondaryDisciplineIds,
        bestSuitedForIds,
        currentlyCompetingInIds,
        experiencedThroughIds,
        feiPassport,
        equiVaultAvailable,
        showHighlights: showHighlights || null,
        usefNumber: usef.value,
      }),
      ...buildHorseListingRelationWrites({
        name,
        age: age ? Number(age) : null,
        height: height || null,
        location: location || null,
        description,
        keyDetails: keyDetails || null,
        isPublished: false,
        image: null,
        breedOptionId,
        sexOptionId,
        primaryDisciplineId,
        pricingVisibilityOptionId,
        colorOptionId,
        importStatusOptionId,
        sire,
        dam,
        damSire,
        sireOptionId: null,
        damOptionId: null,
        damSireOptionId: null,
        saleTypeIds,
        secondaryDisciplineIds,
        bestSuitedForIds,
        currentlyCompetingInIds,
        experiencedThroughIds,
        feiPassport,
        equiVaultAvailable,
        showHighlights: showHighlights || null,
        usefNumber: usef.value,
      }),
    },
  });

  try {
    await createHorseEquiTag(seller.id, horse.id);
  } catch (error) {
    console.error('Failed to create horse EquiTag', error);
    await prisma.horse.delete({ where: { id: horse.id } }).catch(() => null);
    await deletePublicAsset(horse.image).catch(() => null);

    return NextResponse.json(createApiError("STORAGE_ERROR", "Horse could not be created because its EquiTag could not be generated. Please try again.", { retryable: true }), { status: 500 });
  }

  void trackProductEventSafely({
    actorUserId: session.user.id,
    eventType: "HORSE_CREATION",
    horseId: horse.id,
  });

  return NextResponse.json(
    { ...(await prisma.horse.findUnique({
      where: { id: horse.id },
    })), horseId: horse.id, draft: true }
  );
}
