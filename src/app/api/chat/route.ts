import { startWebTurn } from "~/server/channels/web-chat";
import { startWebTurnRequest } from "~/server/channels/web-chat.schema";
import { webChatErrorResponse } from "~/server/channels/web-chat-error-response";
import { auth } from "~/server/better-auth";
import { InvalidInputError, UnauthorizedError } from "~/server/errors";

// Vercel Hobby's ceiling, and `turnMaxDurationSeconds` (a test keeps them equal); Next needs a literal here.
export const maxDuration = 300;

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (session === null) return webChatErrorResponse(new UnauthorizedError());
  const body = startWebTurnRequest.safeParse(
    await request.json().catch(() => null),
  );
  if (!body.success) return webChatErrorResponse(new InvalidInputError());
  return startWebTurn({
    ownerId: session.user.id,
    botId: body.data.botId,
    threadId: body.data.id,
    message: body.data.message,
  });
}
