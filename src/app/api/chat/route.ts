import { startWebTurn } from "~/server/channels/web-chat";
import { startWebTurnRequest } from "~/server/channels/web-chat.schema";
import { webChatErrorResponse } from "~/server/channels/web-chat-error-response";
import { readComputerBody } from "~/server/computer/body";
import { auth } from "~/server/better-auth";
import { InvalidInputError, UnauthorizedError } from "~/server/errors";

// Vercel Hobby's ceiling, and `turnMaxDurationSeconds` (a test keeps them equal); Next needs a literal here.
export const maxDuration = 300;

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (session === null) return webChatErrorResponse(new UnauthorizedError());
  // Web-only endpoint: enforce the same owner-origin boundary and bounded
  // body allocation as other approval/usage writes, before parsing JSON.
  if (request.headers.get("Origin") !== new URL(request.url).origin)
    return new Response("Origin rejected", { status: 403 });
  const raw = await readComputerBody(request);
  if ("error" in raw)
    return raw.status === 400
      ? webChatErrorResponse(new InvalidInputError())
      : new Response(raw.error, { status: raw.status });
  const body = startWebTurnRequest.safeParse(raw.data);
  if (!body.success) return webChatErrorResponse(new InvalidInputError());
  return startWebTurn({
    ownerId: session.user.id,
    botId: body.data.botId,
    threadId: body.data.id,
    message: body.data.message,
  });
}
