-- Apply only after the Stage 1 application has been deployed and the
-- description preflight reports zero null or blank values.
ALTER TABLE "Horse"
  ALTER COLUMN "description" SET NOT NULL;

ALTER TABLE "Horse"
  ADD CONSTRAINT "Horse_description_non_blank"
  CHECK (length(btrim("description")) > 0);
