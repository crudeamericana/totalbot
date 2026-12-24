import { auth } from "~/server/better-auth";
import { db } from "~/server/db";
import { env } from "~/env";
import { enforceRateLimit } from "~/server/clients/rate-limit";
import { readComputerBody } from "~/server/computer/body";
import { input } from "~/server/agent-mail/contract";
import { agentMailProvider } from "~/server/agent-mail/provider";
import { mailAction } from "~/server/agent-mail/service";
export const maxDuration = 30;
export async function POST(req: Request) {
  const headers = { "Cache-Control": "no-store" };
  const send = (data: unknown, status = 200) =>
    Response.json(data, { status, headers });
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return send({ error: "Unauthorized" }, 401);
  if (req.headers.get("Origin") !== new URL(req.url).origin)
    return send({ error: "Origin rejected" }, 403);
  const body = await readComputerBody(req);
  if ("error" in body) return send({ error: body.error }, body.status);
  const parsed = input.safeParse(body.data);
  if (!parsed.success) return send({ error: "Invalid request" }, 400);
  try {
    if (parsed.data.action === "connect" || parsed.data.action === "enableSend")
      await enforceRateLimit("agent-mail-connect", session.user.id);
    return send(
      await mailAction(
        db,
        agentMailProvider(),
        env.BETTER_AUTH_SECRET,
        session.user.id,
        parsed.data,
      ),
    );
  } catch {
    return send(
      {
        error:
          "Could not confirm the inbox request. Check the key, inbox address and permissions, or wait before refreshing.",
      },
      409,
    );
  }
}
