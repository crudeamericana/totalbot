ALTER TABLE "ZipbotModelAccess"
  ADD COLUMN "byokSelected" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "byokSealedKey" TEXT,
  ADD COLUMN "groqSealedKey" TEXT,
  ADD COLUMN "groqConfirmedAt" TIMESTAMP(3);
CREATE TABLE "ZipbotProviderDay" (
  "ownerId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  "admitted" INTEGER NOT NULL DEFAULT 0,
  "blockedUntil" TIMESTAMP(3),
  CONSTRAINT "ZipbotProviderDay_pkey" PRIMARY KEY ("ownerId","provider","day"),
  CONSTRAINT "ZipbotProviderDay_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ZipbotProviderDay_provider_check" CHECK ("provider" IN ('openrouter','groq')),
  CONSTRAINT "ZipbotProviderDay_admitted_check" CHECK ("admitted">=0)
);
