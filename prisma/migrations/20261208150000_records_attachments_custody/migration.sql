ALTER TYPE "VaultActivityType" ADD VALUE IF NOT EXISTS 'RECORD_CUSTODY_TRANSFERRED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'RECORD_CUSTODY_RECEIVED';

CREATE TYPE "HorseMessageAttachmentType" AS ENUM ('IMAGE', 'VIDEO');
CREATE TYPE "RecordGrantDisposition" AS ENUM ('PRESERVE', 'REVOKE');

ALTER TABLE "Horse" ADD COLUMN "recordCustodianSellerProfileId" TEXT;
UPDATE "Horse" SET "recordCustodianSellerProfileId" = "sellerProfileId" WHERE "recordCustodianSellerProfileId" IS NULL;
ALTER TABLE "Horse" ALTER COLUMN "recordCustodianSellerProfileId" SET NOT NULL;
ALTER TABLE "Horse" ADD CONSTRAINT "Horse_recordCustodianSellerProfileId_fkey"
  FOREIGN KEY ("recordCustodianSellerProfileId") REFERENCES "SellerProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Horse_recordCustodianSellerProfileId_idx" ON "Horse"("recordCustodianSellerProfileId");

CREATE TABLE "HorseMessageAttachment" (
  "id" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "fileSizeBytes" INTEGER NOT NULL,
  "type" "HorseMessageAttachmentType" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "HorseMessageAttachment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "HorseMessageAttachment_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "HorseMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "HorseMessageAttachment_messageId_idx" ON "HorseMessageAttachment"("messageId");

CREATE TABLE "RecordCustodyTransfer" (
  "id" TEXT NOT NULL,
  "horseId" TEXT NOT NULL,
  "fromSellerProfileId" TEXT NOT NULL,
  "toSellerProfileId" TEXT NOT NULL,
  "initiatedByUserId" TEXT NOT NULL,
  "grantDisposition" "RecordGrantDisposition" NOT NULL,
  "activeRecordCount" INTEGER NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RecordCustodyTransfer_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RecordCustodyTransfer_horseId_fkey" FOREIGN KEY ("horseId") REFERENCES "Horse"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RecordCustodyTransfer_fromSellerProfileId_fkey" FOREIGN KEY ("fromSellerProfileId") REFERENCES "SellerProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RecordCustodyTransfer_toSellerProfileId_fkey" FOREIGN KEY ("toSellerProfileId") REFERENCES "SellerProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RecordCustodyTransfer_initiatedByUserId_fkey" FOREIGN KEY ("initiatedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RecordCustodyTransfer_idempotencyKey_key" ON "RecordCustodyTransfer"("idempotencyKey");
CREATE INDEX "RecordCustodyTransfer_horseId_createdAt_idx" ON "RecordCustodyTransfer"("horseId", "createdAt");
CREATE INDEX "RecordCustodyTransfer_fromSellerProfileId_idx" ON "RecordCustodyTransfer"("fromSellerProfileId");
CREATE INDEX "RecordCustodyTransfer_toSellerProfileId_idx" ON "RecordCustodyTransfer"("toSellerProfileId");
