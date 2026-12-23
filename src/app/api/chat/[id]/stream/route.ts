import { resumeWebTurn } from "~/server/channels/web-chat";
import { webChatId } from "~/server/channels/web-chat.schema";
import { webChatErrorResponse } from "~/server/channels/web-chat-error-response";
import { auth } from "~/server/better-auth";
import { NotFoundError, UnauthorizedError } from "~/server/errors";

// Vercel Hobby's ceiling, and `turnMaxDurationSeconds` (a test keeps them equal); Next needs a literal here.
export const maxDuration = 300;

// The AI SDK's default resume URL, which `useChat({ resume: true })` calls on mount.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (session === null) return webChatErrorResponse(new UnauthorizedError());
  const threadId = webChatId.safeParse((await params).id);
  if (!threadId.success)
    return webChatErrorResponse(new NotFoundError("conversation"));
  return resumeWebTurn({ ownerId: session.user.id, threadId: threadId.data });
}
