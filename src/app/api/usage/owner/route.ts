import { auth } from "~/server/better-auth";
import { db } from "~/server/db";
import { readComputerBody } from "~/server/computer/body";
import { input, setDailyLimit, usageStatus } from "~/server/usage/service";
export async function POST(req: Request) {
  const headers = { "Cache-Control": "no-store" };
  const send = (v: unknown, status = 200) =>
    Response.json(v, { headers, status });
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return send({ error: "Unauthorized" }, 401);
  if (req.headers.get("Origin") !== new URL(req.url).origin)
    return send({ error: "Origin rejected" }, 403);
  const body = await readComputerBody(req);
  if ("error" in body) return send({ error: body.error }, body.status);
  const parsed = input.safeParse(body.data);
  if (!parsed.success) return send({ error: "Invalid request" }, 400);
  try {
    return send(
      parsed.data.action === "status"
        ? await usageStatus(db, session.user.id)
        : await setDailyLimit(db, session.user.id, parsed.data.dailyLimit),
    );
  } catch {
    return send({ error: "Could not confirm usage settings." }, 500);
  }
}
