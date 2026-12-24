import { DailyUsageLimitError } from "~/server/usage/service";
import { readComputerBody } from "~/server/computer/body";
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
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin)
    return Response.json(
      { error: "Origin rejected" },
      { status: 403, headers },
    );
  const body = await readComputerBody(request);
  if ("error" in body)
    return Response.json(
      { error: body.error },
      { status: body.status, headers },
    );
  const parsed = ownerInput.safeParse(body.data);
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
    if (e instanceof DailyUsageLimitError) return Response.json({error:e.userMessage},{status:429,headers});
    return Response.json(
      { error: "Computer request rejected" },
      { status: e instanceof ComputerDenied ? 403 : 500, headers },
    );
  }
}
