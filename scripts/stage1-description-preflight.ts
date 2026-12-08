import prisma from "@/lib/db/prisma";

async function main() {
  const [result] = await prisma.$queryRaw<Array<{ count: bigint }>>`
    SELECT COUNT(*)::bigint AS count
    FROM "Horse"
    WHERE "description" IS NULL OR length(btrim("description")) = 0
  `;
  const blankDescriptions = Number(result?.count ?? 0);

  if (blankDescriptions > 0) {
    throw new Error(`Stage 1 description preflight failed: ${blankDescriptions} horse(s) have a null or blank description.`);
  }

  console.log("Stage 1 description preflight passed: every horse has a non-empty description.");
}

main()
  .finally(() => prisma.$disconnect());
