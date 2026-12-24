CREATE TABLE "ZipbotDelegation" (
 "id" TEXT PRIMARY KEY,
 "ownerId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "parentId" TEXT NOT NULL REFERENCES "Bot"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "specialistId" TEXT NOT NULL REFERENCES "Bot"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "specialistName" TEXT NOT NULL,
 "runId" TEXT NOT NULL,
 "brief" TEXT NOT NULL,
 "state" TEXT NOT NULL CHECK ("state" IN ('running','succeeded','failed')),
 "result" TEXT,
 "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "deadline" TIMESTAMP(3) NOT NULL,
 "finishedAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "ZipbotDelegation_ownerId_runId_key" ON "ZipbotDelegation"("ownerId","runId");
CREATE INDEX "ZipbotDelegation_ownerId_startedAt_idx" ON "ZipbotDelegation"("ownerId","startedAt");
