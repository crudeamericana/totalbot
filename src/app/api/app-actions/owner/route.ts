import { DailyUsageLimitError } from "~/server/usage/service";
import { auth } from "~/server/better-auth";
import { db } from "~/server/db";
import { readComputerBody } from "~/server/computer/body";
import { input } from "~/server/app-actions/contract";
import { gmailProvider } from "~/server/app-actions/provider";
import { approve, Denied, list } from "~/server/app-actions/service";
export const maxDuration = 90;
export async function POST(req: Request) {
  const headers = { "Cache-Control": "no-store" };
  const send = (data: unknown, status = 200) =>
    Response.json(data, { headers, status });
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return send({ error: "Unauthorized" }, 401);
  if (req.headers.get("Origin") !== new URL(req.url).origin)
    return send({ error: "Origin rejected" }, 403);
  const body = await readComputerBody(req);
  if ("error" in body) return send({ error: body.error }, body.status);
  const parsed = input.safeParse(body.data);
  if (!parsed.success) return send({ error: "Invalid request" }, 400);
  try {
    const ownerId = session.user.id;
    if (parsed.data.action === "list")
      return send({ actions: await list(db, ownerId) });
    const a = parsed.data;
    return send(
      await approve(
        db,
        gmailProvider,
        ownerId,
        a.id,
        a.expectedHash,
        a.approved,
      ),
    );
  } catch (e) {
    if (e instanceof DailyUsageLimitError) return send({error:e.userMessage},429);
    return send(
      { error: "App request rejected. Refresh before trying again." },
      e instanceof Denied ? 403 : 500,
    );
  }
}
