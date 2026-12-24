CREATE TABLE "ZipbotModelAccess" (
    "ownerId" TEXT NOT NULL,
    "freeSelected" BOOLEAN NOT NULL DEFAULT false,
    "sealedKey" TEXT,
    "version" TEXT NOT NULL,
    "stateHash" TEXT,
    "sealedVerifier" TEXT,
    "sessionHash" TEXT,
    "expiresAt" TIMESTAMP(3),
    CONSTRAINT "ZipbotModelAccess_pkey" PRIMARY KEY ("ownerId"),
    CONSTRAINT "ZipbotModelAccess_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
