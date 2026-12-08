ALTER TABLE "SellerProfile"
  ADD COLUMN "instagram" TEXT,
  ADD COLUMN "facebook" TEXT,
  ADD COLUMN "tiktok" TEXT,
  ADD COLUMN "youtube" TEXT;

DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
EXCEPTION
  WHEN insufficient_privilege OR undefined_file OR feature_not_supported THEN
    RAISE NOTICE 'pg_trgm is unavailable; marketplace search will use PostgreSQL ILIKE without trigram indexes';
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
    CREATE INDEX "Horse_name_trgm_idx" ON "Horse" USING GIN (lower("name") gin_trgm_ops);
    CREATE INDEX "SellerProfile_displayName_trgm_idx" ON "SellerProfile" USING GIN (lower("displayName") gin_trgm_ops);
  END IF;
END $$;
