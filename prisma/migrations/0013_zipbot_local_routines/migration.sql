CREATE TABLE "LocalRoutineDispatch" (
    "id" TEXT NOT NULL,
    "routineId" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "claimedAt" TIMESTAMP(3) NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'pending',
    "availableAt" TIMESTAMP(3) NOT NULL,
    "leaseUntil" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "finishedAt" TIMESTAMP(3),
    CONSTRAINT "LocalRoutineDispatch_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LocalRoutineDispatch_state_check" CHECK ("state" IN ('pending','running','done','interrupted')),
    CONSTRAINT "LocalRoutineDispatch_routineId_fkey" FOREIGN KEY ("routineId") REFERENCES "Routine"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "LocalRoutineDispatch_routineId_dueAt_key" ON "LocalRoutineDispatch"("routineId", "dueAt");
CREATE INDEX "LocalRoutineDispatch_state_availableAt_idx" ON "LocalRoutineDispatch"("state", "availableAt");
CREATE INDEX "LocalRoutineDispatch_state_leaseUntil_idx" ON "LocalRoutineDispatch"("state", "leaseUntil");
CREATE INDEX "LocalRoutineDispatch_finishedAt_idx" ON "LocalRoutineDispatch"("finishedAt");
