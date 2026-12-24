import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
type Config = { machineId: string; origin: string; key: string };
const machine = z.string().regex(/^m_[a-zA-Z0-9_-]{1,126}$/);
const operation = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
export function wakeConfig(
  ownerId: string,
  env: Record<string, string | undefined> = process.env,
): Config | null {
  if (
    !env.TOTALBOT_INSTABOX_OWNER_ID ||
    ownerId !== env.TOTALBOT_INSTABOX_OWNER_ID
  )
    return null;
  const parsed = machine.safeParse(env.TOTALBOT_INSTABOX_MACHINE_ID);
  const key = env.INSTABOX_API_KEY;
  let origin: URL;
  try {
    origin = new URL(env.BETTER_AUTH_URL ?? "");
  } catch {
    return null;
  }
  if (
    !parsed.success ||
    !key ||
    origin.protocol !== "https:" ||
    origin.username ||
    origin.password ||
    origin.search ||
    origin.hash ||
    origin.pathname !== "/"
  )
    return null;
  return { machineId: parsed.data, origin: origin.origin, key };
}
const exactOp = z.object({
  id: operation,
  machineId: machine,
  state: z.enum(["queued", "running", "succeeded", "failed"]),
});
const result = z.object({ exitCode: z.number().int(), timedOut: z.boolean() });
const failure = z.object({ error: z.object({ code: z.string() }) });
type Fetch = typeof fetch;
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export async function runInstabox(
  c: Config,
  request: Fetch = fetch,
  sleep = pause,
) {
  const base = "https://api.instabox.sh/v1";
  const hdr = {
    Authorization: "Bearer " + c.key,
    "Content-Type": "application/json",
  };
  const deadline = Date.now() + 90000;
  const call = async (
    path: string,
    method: "GET" | "POST",
    body?: unknown,
    idem = false,
  ) => {
    const response = await request(base + path, {
      method,
      headers: { ...hdr, ...(idem ? { "Idempotency-Key": randomUUID() } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      redirect: "error",
      signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
    });
    return {
      status: response.status,
      body: (await response.json()) as unknown,
    };
  };
  // Fixed argv; no arbitrary broker, command, URL or machine ID from user/model.
  const exec = () =>
    call("/machines/" + c.machineId + "/exec", "POST", {
      argv: [
        "python3",
        "/data/home/.totalbot-worker/bootstrap.py",
        "--origin",
        c.origin,
        "--base",
        "/data/home/.totalbot-worker",
        "--workspace",
        "/data/home/totalbot-workspace",
        "--seconds",
        "30",
      ],
      timeoutSeconds: 60,
      noHistory: true,
    });
  let r = await exec();
  const err = failure.safeParse(r.body);
  if (
    r.status === 409 &&
    err.success &&
    err.data.error.code === "machine_not_running"
  ) {
    // Exact positive denial is the only condition allowing a second exec.
    const started = await call(
      "/machines/" + c.machineId + "/start",
      "POST",
      {},
      true,
    );
    const op = exactOp.safeParse(started.body);
    if (
      started.status !== 202 ||
      !op.success ||
      op.data.machineId !== c.machineId
    )
      throw Error("Machine start not verified");
    let state = op.data.state;
    for (
      let i = 0;
      (state === "queued" || state === "running") && i < 15;
      i++
    ) {
      await sleep(1000);
      const next = await call("/operations/" + op.data.id, "GET");
      const progress = exactOp.safeParse(next.body);
      if (
        next.status !== 200 ||
        !progress.success ||
        progress.data.id !== op.data.id ||
        progress.data.machineId !== c.machineId
      )
        throw Error("Machine operation not verified");
      state = progress.data.state;
    }
    if (state !== "succeeded")
      throw Error("Machine readiness not verified; check dashboard");
    r = await exec();
  }
  const parsed = result.safeParse(r.body);
  if (
    r.status !== 200 ||
    !parsed.success ||
    parsed.data.exitCode !== 0 ||
    parsed.data.timedOut
  )
    throw Error("Worker window not confirmed; check computer status");
  // Never return provider stdout/stderr to model or browser.
  return { workerWindowCompleted: true };
}
