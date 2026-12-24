import { auth } from "~/server/better-auth";
import { db } from "~/server/db";
import { env } from "~/env";
import { checkedOrigin, finishFree } from "~/server/model-access/service";
export async function GET(req: Request) {
  const origin = checkedOrigin(env.BETTER_AUTH_URL);
  const result = (ok: boolean) =>
    new Response(null, {
      status: 303,
      headers: {
        Location: new URL(
          ok ? "/model/extras" : "/model?connection=retry",
          origin,
        ).href,
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  if (
    env.ZIPBOT_MODEL_MODE === "ollama_local" ||
    new URL(req.url).origin !== origin
  )
    return result(false);
  try {
    const session = await auth.api.getSession({ headers: req.headers });
    if (!session) return result(false);
    const u = new URL(req.url);
    const code = u.searchParams.getAll("code"),
      state = u.searchParams.getAll("state");
    if (code.length !== 1 || state.length !== 1) return result(false);
    await finishFree(
      db,
      session.user.id,
      session.session.id,
      state[0]!,
      code[0]!,
      env.BETTER_AUTH_SECRET,
    );
    return result(true);
  } catch {
    return result(false);
  }
}
