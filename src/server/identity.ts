import "server-only";

/** Composio keys connected accounts by the owner, so every bot of one owner shares them. */
export const composioUserId = (ownerId: string) => ownerId;

/** Better Memory scopes: the bot is the user, the owner the group and the thread the session. */
export const memoryIds = (
  bot: { id: string; ownerId: string },
  threadId: string,
) => ({ userId: bot.id, groupId: bot.ownerId, sessionId: threadId });
