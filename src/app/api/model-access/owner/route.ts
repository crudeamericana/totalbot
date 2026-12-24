import { auth } from "~/server/better-auth";
import { db } from "~/server/db";
import { env } from "~/env";
import { readComputerBody } from "~/server/computer/body";
import {
  checkedOrigin,
  disconnectFree,
  startFree,
  status,
  selectExistingGateway,
} from "~/server/model-access/service";
import { z } from "zod";
const input = z.strictObject({
  action: z.enum(["status", "connect", "disconnect", "gateway"]),
});
export async function POST(req: Request) {
  const send = (value: unknown, status = 200) =>
    Response.json(value, {
      status,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return send({ error: "Sign in first" }, 401);
  try {
    const origin = checkedOrigin(env.BETTER_AUTH_URL);
    if (
      req.headers.get("Origin") !== origin ||
      new URL(req.url).origin !== origin
    )
      return send({ error: "Open your configured ZipBot address" }, 403);
    const body = await readComputerBody(req);
    if ("error" in body) return send({ error: body.error }, body.status);
    const parsed = input.safeParse(body.data);
    if (!parsed.success) return send({ error: "Invalid request" }, 400);
    if (parsed.data.action === "connect")
      return send({
        url: await startFree(
          db,
          session.user.id,
          session.session.id,
          origin,
          env.BETTER_AUTH_SECRET,
        ),
      });
    if (parsed.data.action === "gateway")
      await selectExistingGateway(db, session.user.id);
    if (parsed.data.action === "disconnect")
      await disconnectFree(db, session.user.id);
    return send(await status(db, session.user.id));
  } catch {
    return send({ error: "Could not connect. Try again." }, 400);
  }
}
