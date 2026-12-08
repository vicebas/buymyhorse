-- Stage 1 additive fields. Description remains nullable at the database level
-- until the application enforcing non-empty descriptions has been deployed.
ALTER TABLE "Horse"
  ADD COLUMN "usefNumber" TEXT,
  ADD COLUMN "primaryImageFileSizeBytes" INTEGER;

ALTER TABLE "HorseMedia"
  ADD COLUMN "fileSizeBytes" INTEGER;

CREATE INDEX "Horse_usefNumber_idx" ON "Horse"("usefNumber");
