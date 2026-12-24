import { DailyUsageLimitError } from "~/server/usage/service";
import { auth } from "~/server/better-auth";
import { db } from "~/server/db";
import { env } from "~/env";
import { readComputerBody } from "~/server/computer/body";
import { agentMailProvider } from "~/server/agent-mail/provider";
import { ownerInput } from "~/server/mail-approvals/contract";
import {
  decideMail,
  listMail,
  MailDenied,
} from "~/server/mail-approvals/service";
export const maxDuration = 60;
export async function POST(req: Request) {
  const headers = { "Cache-Control": "no-store" },
    send = (value: unknown, status = 200) =>
      Response.json(value, { status, headers });
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return send({ error: "Unauthorized" }, 401);
  if (req.headers.get("Origin") !== new URL(req.url).origin)
    return send({ error: "Origin rejected" }, 403);
  const body = await readComputerBody(req);
  if ("error" in body) return send({ error: body.error }, body.status);
  const parsed = ownerInput.safeParse(body.data);
  if (!parsed.success) return send({ error: "Invalid request" }, 400);
  const ownerId = session.user.id;
  try {
    return send(
      parsed.data.action === "list"
        ? { actions: await listMail(db, ownerId) }
        : await decideMail(
            db,
            agentMailProvider(),
            env.BETTER_AUTH_SECRET,
            ownerId,
            parsed.data.id,
            parsed.data.digest,
            parsed.data.approve,
          ),
    );
  } catch (e) {
    if (e instanceof DailyUsageLimitError) return send({error:e.userMessage},429);
    return send(
      { error: "Mail request rejected. Check inbox settings or refresh." },
      e instanceof MailDenied ? 403 : 500,
    );
  }
}
