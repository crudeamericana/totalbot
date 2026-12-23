CREATE TABLE "TotalbotComputer" (
 "ownerId" TEXT PRIMARY KEY REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "enrollmentHash" TEXT UNIQUE, "enrollmentExpires" TIMESTAMP(3),
 "deviceHash" TEXT UNIQUE, "deviceExpires" TIMESTAMP(3),
 "heartbeat" TIMESTAMP(3), "disabled" BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE TABLE "TotalbotJob" (
 "id" TEXT PRIMARY KEY,
 "ownerId" TEXT NOT NULL REFERENCES "TotalbotComputer"("ownerId") ON DELETE CASCADE ON UPDATE CASCADE,
 "botId" TEXT NOT NULL REFERENCES "Bot"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "idem" TEXT NOT NULL,
 "payload" JSONB NOT NULL, "payloadHash" TEXT NOT NULL,
 "state" TEXT NOT NULL CHECK ("state" IN ('queued','leased','running','waiting_approval','succeeded','failed','cancelled')),
 "leaseHash" TEXT, "leaseExpires" TIMESTAMP(3),
 "approvalExpires" TIMESTAMP(3), "approvedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "result" JSONB
);
CREATE UNIQUE INDEX "TotalbotJob_ownerId_idem_key" ON "TotalbotJob"("ownerId","idem");
CREATE INDEX "TotalbotJob_ownerId_state_createdAt_idx" ON "TotalbotJob"("ownerId","state","createdAt");
CREATE TABLE "TotalbotJobEvent" (
 "id" SERIAL PRIMARY KEY,
 "jobId" TEXT NOT NULL REFERENCES "TotalbotJob"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "state" TEXT NOT NULL, "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "TotalbotJobEvent_jobId_at_idx" ON "TotalbotJobEvent"("jobId","at");
