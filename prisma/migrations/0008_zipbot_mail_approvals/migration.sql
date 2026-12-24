ALTER TABLE "ZipbotAgentMail" ADD COLUMN "sendSealedKey" TEXT, ADD COLUMN "sendVersion" TEXT, ADD COLUMN "allowedRecipients" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
CREATE TABLE "ZipbotMailAction" (
 "id" TEXT PRIMARY KEY,
 "ownerId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "botId" TEXT NOT NULL REFERENCES "Bot"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "runId" TEXT NOT NULL,
 "inboxVersion" TEXT NOT NULL,
 "sendVersion" TEXT,
 "email" TEXT NOT NULL,
 "payload" JSONB NOT NULL,
 "digest" TEXT NOT NULL,
 "state" TEXT NOT NULL CHECK ("state" IN ('waiting_approval','running','succeeded','failed','cancelled','unconfirmed')),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "expiresAt" TIMESTAMP(3) NOT NULL,
 "approvedAt" TIMESTAMP(3),
 "deadline" TIMESTAMP(3),
 "finishedAt" TIMESTAMP(3),
 "result" JSONB
);
CREATE UNIQUE INDEX "ZipbotMailAction_ownerId_runId_digest_key" ON "ZipbotMailAction"("ownerId","runId","digest");
CREATE INDEX "ZipbotMailAction_ownerId_state_createdAt_idx" ON "ZipbotMailAction"("ownerId","state","createdAt");
