-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "BotPalette" AS ENUM ('brown', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet', 'pink', 'gray', 'cream');

-- CreateEnum
CREATE TYPE "BotShape" AS ENUM ('ghost', 'witch_hat', 'cloud', 'star', 'bull', 'bunny', 'cat', 'book', 'rocket');

-- CreateEnum
CREATE TYPE "ChannelId" AS ENUM ('telegram', 'imessage', 'slack');

-- CreateEnum
CREATE TYPE "RunSource" AS ENUM ('chat', 'routine', 'trigger', 'delegation');

-- CreateEnum
CREATE TYPE "RunStatus" AS ENUM ('running', 'succeeded', 'failed');

-- CreateEnum
CREATE TYPE "McpAuthScheme" AS ENUM ('NO_AUTH', 'API_KEY', 'DCR_OAUTH');

-- CreateTable
CREATE TABLE "Bot" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "palette" "BotPalette" NOT NULL,
    "shape" "BotShape" NOT NULL,
    "isMain" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Bot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelLink" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "channel" "ChannelId" NOT NULL,
    "externalId" TEXT NOT NULL,
    "details" JSONB,
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChannelLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LinkCode" (
    "code" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "channel" "ChannelId" NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LinkCode_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "Thread" (
    "id" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Thread_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "botId" TEXT,
    "channel" "ChannelId",
    "role" TEXT NOT NULL,
    "parts" JSONB NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Routine" (
    "id" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "cron" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "nextRunAt" TIMESTAMP(3),
    "outputFormat" TEXT,
    "outputChannels" "ChannelId"[] DEFAULT ARRAY[]::"ChannelId"[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Routine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TriggerSubscription" (
    "id" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "composioTriggerId" TEXT NOT NULL,
    "triggerSlug" TEXT NOT NULL,
    "toolkitSlug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "instructions" TEXT,
    "outputFormat" TEXT,
    "outputChannels" "ChannelId"[] DEFAULT ARRAY[]::"ChannelId"[],
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TriggerSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Run" (
    "id" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "source" "RunSource" NOT NULL,
    "sourceId" TEXT,
    "status" "RunStatus" NOT NULL,
    "toolCalls" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "Run_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomMcpServer" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "toolkitSlug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "authScheme" "McpAuthScheme" NOT NULL,
    "discoveryUrl" TEXT,
    "connectedAccountId" TEXT,

    CONSTRAINT "CustomMcpServer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session" (
    "id" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL,

    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bettermemory_files" (
    "path" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "etag" TEXT NOT NULL,

    CONSTRAINT "bettermemory_files_pkey" PRIMARY KEY ("path")
);

-- CreateTable
CREATE TABLE "bettermemory_messages" (
    "position" BIGSERIAL NOT NULL,
    "owner" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "at" TEXT,

    CONSTRAINT "bettermemory_messages_pkey" PRIMARY KEY ("position")
);

-- CreateTable
CREATE TABLE "bettermemory_index_entries" (
    "collection" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "keys" JSONB NOT NULL,
    "terms" tsvector,
    "trigrams" TEXT[],
    "vector" DOUBLE PRECISION[],
    "message_position" BIGINT,
    "file_path" TEXT,

    CONSTRAINT "bettermemory_index_entries_pkey" PRIMARY KEY ("collection","id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Bot_ownerId_nameKey_key" ON "Bot"("ownerId", "nameKey");

-- CreateIndex
CREATE INDEX "ChannelLink_ownerId_idx" ON "ChannelLink"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelLink_channel_externalId_key" ON "ChannelLink"("channel", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "Thread_botId_key" ON "Thread"("botId");

-- CreateIndex
CREATE INDEX "Message_threadId_createdAt_idx" ON "Message"("threadId", "createdAt");

-- CreateIndex
CREATE INDEX "Routine_botId_idx" ON "Routine"("botId");

-- CreateIndex
CREATE INDEX "Routine_enabled_nextRunAt_idx" ON "Routine"("enabled", "nextRunAt");

-- CreateIndex
CREATE UNIQUE INDEX "TriggerSubscription_composioTriggerId_key" ON "TriggerSubscription"("composioTriggerId");

-- CreateIndex
CREATE INDEX "TriggerSubscription_botId_idx" ON "TriggerSubscription"("botId");

-- CreateIndex
CREATE INDEX "Run_botId_startedAt_idx" ON "Run"("botId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CustomMcpServer_toolkitSlug_key" ON "CustomMcpServer"("toolkitSlug");

-- CreateIndex
CREATE INDEX "CustomMcpServer_ownerId_idx" ON "CustomMcpServer"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "user_email_key" ON "user"("email");

-- CreateIndex
CREATE INDEX "session_userId_idx" ON "session"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "session_token_key" ON "session"("token");

-- CreateIndex
CREATE INDEX "account_userId_idx" ON "account"("userId");

-- CreateIndex
CREATE INDEX "verification_identifier_idx" ON "verification"("identifier");

-- CreateIndex
CREATE INDEX "bettermemory_files_text" ON "bettermemory_files" USING HASH ("text");

-- CreateIndex
CREATE INDEX "bettermemory_messages_text" ON "bettermemory_messages" USING HASH ("text");

-- CreateIndex
CREATE UNIQUE INDEX "bettermemory_messages_owner_session_id_id_key" ON "bettermemory_messages"("owner", "session_id", "id");

-- CreateIndex
CREATE INDEX "bettermemory_index_entries_terms" ON "bettermemory_index_entries" USING GIN ("terms");

-- CreateIndex
CREATE INDEX "bettermemory_index_entries_trigrams" ON "bettermemory_index_entries" USING GIN ("trigrams");

-- CreateIndex
CREATE INDEX "bettermemory_index_entries_keys" ON "bettermemory_index_entries" USING GIN ("keys" jsonb_path_ops);

-- CreateIndex
CREATE INDEX "bettermemory_index_entries_message_position" ON "bettermemory_index_entries"("message_position");

-- CreateIndex
CREATE INDEX "bettermemory_index_entries_file_path" ON "bettermemory_index_entries"("file_path");

-- AddForeignKey
ALTER TABLE "Bot" ADD CONSTRAINT "Bot_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelLink" ADD CONSTRAINT "ChannelLink_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinkCode" ADD CONSTRAINT "LinkCode_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Thread" ADD CONSTRAINT "Thread_botId_fkey" FOREIGN KEY ("botId") REFERENCES "Bot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "Thread"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_botId_fkey" FOREIGN KEY ("botId") REFERENCES "Bot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Routine" ADD CONSTRAINT "Routine_botId_fkey" FOREIGN KEY ("botId") REFERENCES "Bot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TriggerSubscription" ADD CONSTRAINT "TriggerSubscription_botId_fkey" FOREIGN KEY ("botId") REFERENCES "Bot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Run" ADD CONSTRAINT "Run_botId_fkey" FOREIGN KEY ("botId") REFERENCES "Bot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomMcpServer" ADD CONSTRAINT "CustomMcpServer_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account" ADD CONSTRAINT "account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Generated by `bettermemory generate`: the search tables and indexes your ORM does not model.
-- Run it after the migration that creates the bettermemory tables.
CREATE INDEX IF NOT EXISTS bettermemory_index_entries_terms ON bettermemory_index_entries USING gin (terms);
CREATE INDEX IF NOT EXISTS bettermemory_index_entries_trigrams ON bettermemory_index_entries USING gin (trigrams);
CREATE INDEX IF NOT EXISTS bettermemory_index_entries_keys ON bettermemory_index_entries USING gin (keys jsonb_path_ops);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_search') THEN
    CREATE INDEX IF NOT EXISTS bettermemory_messages_bm25 ON bettermemory_messages USING bm25 (position, (text::pdb.simple('stemmer=english')));
    CREATE INDEX IF NOT EXISTS bettermemory_files_bm25 ON bettermemory_files USING bm25 (path, (text::pdb.simple('stemmer=english')));
    CREATE INDEX IF NOT EXISTS bettermemory_messages_text ON bettermemory_messages USING hash (text);
    CREATE INDEX IF NOT EXISTS bettermemory_files_text ON bettermemory_files USING hash (text);
    CREATE INDEX IF NOT EXISTS bettermemory_index_entries_message_position ON bettermemory_index_entries (message_position);
    CREATE INDEX IF NOT EXISTS bettermemory_index_entries_file_path ON bettermemory_index_entries (file_path);
  END IF;
END $$;

-- At most one main bot per owner (the app keeps exactly one); Prisma cannot express a partial index.
CREATE UNIQUE INDEX "bot_one_main_per_owner" ON "Bot"("ownerId") WHERE "isMain";

CREATE EXTENSION IF NOT EXISTS vector;
