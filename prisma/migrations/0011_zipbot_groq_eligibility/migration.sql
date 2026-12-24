-- Older confirmations covered pricing only, not the provider's permitted use.
-- Preserve the owner credential, but suspend routing until fresh explicit
-- eligible developer/business + Free-plan confirmation. No quota resets.
UPDATE "ZipbotModelAccess"
SET "groqConfirmedAt" = NULL
WHERE "groqConfirmedAt" IS NOT NULL;
