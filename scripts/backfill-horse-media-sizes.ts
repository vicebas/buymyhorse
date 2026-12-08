import prisma from "@/lib/db/prisma";
import { readPublicAssetHead } from "@/lib/storage/public-assets";

const media = await prisma.horseMedia.findMany({
  where: { fileSizeBytes: null },
  select: { id: true, originalPath: true },
});

let updatedMedia = 0;
for (const item of media) {
  try {
    const head = await readPublicAssetHead(item.originalPath);
    if (head.contentLength !== null) {
      await prisma.horseMedia.update({
        where: { id: item.id },
        data: { fileSizeBytes: head.contentLength },
      });
      updatedMedia += 1;
    }
  } catch (error) {
    console.warn(`Could not resolve original size for HorseMedia ${item.id}:`, error instanceof Error ? error.message : error);
  }
}

const horses = await prisma.horse.findMany({
  where: { image: { not: null }, primaryImageFileSizeBytes: null },
  select: { id: true, image: true },
});

let updatedPrimaryImages = 0;
for (const horse of horses) {
  if (!horse.image) continue;
  try {
    const head = await readPublicAssetHead(horse.image);
    if (head.contentLength !== null) {
      await prisma.horse.update({
        where: { id: horse.id },
        data: { primaryImageFileSizeBytes: head.contentLength },
      });
      updatedPrimaryImages += 1;
    }
  } catch (error) {
    console.warn(`Could not resolve primary image size for Horse ${horse.id}:`, error instanceof Error ? error.message : error);
  }
}

console.log(`Backfilled ${updatedMedia} media sizes and ${updatedPrimaryImages} primary image sizes.`);
await prisma.$disconnect();
