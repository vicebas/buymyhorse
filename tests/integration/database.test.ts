import { afterAll, describe, expect, it } from "vitest";

import prisma from "@/lib/db/prisma";

afterAll(() => prisma.$disconnect());

describe("test database", () => {
  it("has the current Prisma migrations applied", async () => {
    const rows = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN ('User', 'Horse', '_prisma_migrations')
    `;
    expect(new Set(rows.map((row) => row.table_name))).toEqual(
      new Set(["User", "Horse", "_prisma_migrations"])
    );
  });

  it("has the Stage 1 media fields and required non-blank description constraint", async () => {
    const columns = await prisma.$queryRaw<Array<{ table_name: string; column_name: string; is_nullable: string }>>`
      SELECT table_name, column_name, is_nullable
      FROM information_schema.columns
      WHERE (table_name = 'Horse' AND column_name IN ('usefNumber', 'primaryImageFileSizeBytes', 'description'))
         OR (table_name = 'HorseMedia' AND column_name = 'fileSizeBytes')
    `;
    expect(columns).toEqual(expect.arrayContaining([
      expect.objectContaining({ table_name: "Horse", column_name: "usefNumber", is_nullable: "YES" }),
      expect.objectContaining({ table_name: "Horse", column_name: "primaryImageFileSizeBytes", is_nullable: "YES" }),
      expect.objectContaining({ table_name: "Horse", column_name: "description", is_nullable: "NO" }),
      expect.objectContaining({ table_name: "HorseMedia", column_name: "fileSizeBytes", is_nullable: "YES" }),
    ]));
    const constraints = await prisma.$queryRaw<Array<{ constraint_name: string }>>`
      SELECT constraint_name FROM information_schema.table_constraints
      WHERE table_name = 'Horse' AND constraint_name = 'Horse_description_non_blank'
    `;
    expect(constraints).toEqual([{ constraint_name: "Horse_description_non_blank" }]);
  });
});
