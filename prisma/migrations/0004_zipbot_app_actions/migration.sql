CREATE TABLE "ZipbotAppAction" (
 "id" TEXT PRIMARY KEY,
 "ownerId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "botId" TEXT NOT NULL REFERENCES "Bot"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "idem" TEXT NOT NULL,
 "accountId" TEXT NOT NULL,
 "accountLabel" TEXT NOT NULL,
 "accountCreatedAt" TEXT NOT NULL,
 "payloadHash" TEXT NOT NULL,
 "state" TEXT NOT NULL CHECK ("state" IN ('waiting_approval','running','succeeded','failed','cancelled')),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "expiresAt" TIMESTAMP(3) NOT NULL,
 "approvedAt" TIMESTAMP(3),
 "runningDeadline" TIMESTAMP(3),
 "result" JSONB
);
CREATE UNIQUE INDEX "ZipbotAppAction_ownerId_idem_key" ON "ZipbotAppAction"("ownerId","idem");
CREATE INDEX "ZipbotAppAction_ownerId_state_createdAt_idx" ON "ZipbotAppAction"("ownerId","state","createdAt");
