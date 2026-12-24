import { auth } from "~/server/better-auth";
import { db } from "~/server/db";
import { ownerInput } from "~/server/computer/contract";
import { ownerAction, ComputerDenied } from "~/server/computer/service";
import { wakeConfig, runInstabox } from "~/server/computer/instabox";
export const maxDuration = 120;
export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session)
    return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  if (!request.headers.get("Content-Type")?.startsWith("application/json"))
    return Response.json({ error: "JSON required" }, { status: 415, headers });
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin)
    return Response.json(
      { error: "Origin rejected" },
      { status: 403, headers },
    );
  const text = await request.text();
  if (Buffer.byteLength(text) > 65536)
    return Response.json({ error: "Too large" }, { status: 413, headers });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return Response.json(
      { error: "Invalid request" },
      { status: 400, headers },
    );
  }
  const parsed = ownerInput.safeParse(raw);
  if (!parsed.success)
    return Response.json(
      { error: "Invalid request" },
      { status: 400, headers },
    );
  try {
    const config = wakeConfig(session.user.id);
    if (parsed.data.action === "wake") {
      if (!config)
        return Response.json(
          { error: "Machine wake is not configured" },
          { status: 403, headers },
        );
      await ownerAction(db, session.user.id, parsed.data);
      try {
        return Response.json(await runInstabox(config), { headers });
      } catch {
        return Response.json(
          {
            error:
              "Worker window not confirmed; refresh status before retrying",
          },
          { status: 502, headers },
        );
      }
    }
    const result = await ownerAction(db, session.user.id, parsed.data);
    if (parsed.data.action === "list")
      return Response.json({ ...result, wakeAvailable: !!config }, { headers });
    return Response.json(result, { headers });
  } catch (e) {
    return Response.json(
      { error: "Computer request rejected" },
      { status: e instanceof ComputerDenied ? 403 : 500, headers },
    );
  }
}
