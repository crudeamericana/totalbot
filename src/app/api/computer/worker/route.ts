import { readComputerBody } from "~/server/computer/body";
import { db } from "~/server/db";
import { workerInput } from "~/server/computer/contract";
import { workerAction, ComputerDenied } from "~/server/computer/service";
export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  const bearer = request.headers
    .get("Authorization")
    ?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  if (!bearer)
    return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  const body = await readComputerBody(request);
  if ("error" in body)
    return Response.json(
      { error: body.error },
      { status: body.status, headers },
    );
  const parsed = workerInput.safeParse(body.data);
  if (!parsed.success)
    return Response.json(
      { error: "Invalid request" },
      { status: 400, headers },
    );
  try {
    return Response.json(await workerAction(db, bearer, parsed.data), {
      headers,
    });
  } catch (e) {
    return Response.json(
      { error: "Computer request rejected" },
      { status: e instanceof ComputerDenied ? 403 : 500, headers },
    );
  }
}
