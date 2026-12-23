import { z } from "zod";
import { json, type Call } from "../github/github-test-helpers.ts";

export type FakeEnvEntry = {
  id: string;
  key: string;
  type: "encrypted" | "sensitive";
  target: string[];
  value: string;
  updatedAt: number;
};

const upsertSchema = z.object({
  key: z.string(),
  value: z.string(),
  type: z.enum(["encrypted", "sensitive"]),
  target: z.array(z.string()),
});

/** One stored variable; `encrypted` for production and preview unless overridden. */
export const envEntry = (
  key: string,
  value: string,
  overrides: Partial<FakeEnvEntry> = {},
): FakeEnvEntry => ({
  id: `env_${key}_${(overrides.target ?? ["production", "preview"]).join("_")}`,
  key,
  type: "encrypted",
  target: ["production", "preview"],
  value,
  updatedAt: 1,
  ...overrides,
});

/**
 * Vercel's env endpoints over `entries`, in the shapes the live API gives: listing never decrypts (an `encrypted` entry carries ciphertext and `decrypted: false`, a `sensitive` one no value), and only `GET /v1/projects/{id}/env/{envId}` returns an `encrypted` value with `decrypted: true`.
 * `respond` answers a call it owns and returns undefined for any other; each upsert is recorded in `writes`, each removal in `deletes`.
 */
export function fakeVercelEnv(entries: FakeEnvEntry[]) {
  const writes: string[] = [];
  const deletes: string[] = [];
  const world = { entries: [...entries], writes, deletes };
  const respond = (call: Call): Response | undefined => {
    const { pathname } = new URL(call.url);
    const single = /^\/v1\/projects\/[^/]+\/env\/([^/]+)$/.exec(pathname);
    if (call.method === "GET" && single !== null) {
      const found = world.entries.find((e) => e.id === single[1]);
      if (found === undefined) return json({}, { status: 404 });
      const { value, ...rest } = found;
      return json(
        found.type === "encrypted"
          ? { ...rest, decrypted: true, value }
          : { ...rest, decrypted: false },
      );
    }
    const removed = /^\/v9\/projects\/[^/]+\/env\/([^/]+)$/.exec(pathname);
    if (call.method === "DELETE" && removed !== null) {
      const found = world.entries.find((e) => e.id === removed[1]);
      if (found === undefined) return json({}, { status: 404 });
      world.deletes.push(found.key);
      world.entries = world.entries.filter((e) => e !== found);
      return json(found);
    }
    if (!/^\/v(9|10)\/projects\/[^/]+\/env$/.test(pathname)) return undefined;
    if (call.method === "GET")
      return json({
        envs: world.entries.map(({ value, ...rest }) =>
          rest.type === "encrypted"
            ? {
                ...rest,
                decrypted: false,
                value: `ciphertext-${Buffer.from(value).toString("hex")}`,
              }
            : rest,
        ),
      });
    if (call.method !== "POST") return undefined;
    const body = upsertSchema.parse(JSON.parse(call.body ?? "{}"));
    world.writes.push(body.key);
    const made = envEntry(body.key, body.value, {
      type: body.type,
      target: body.target,
      updatedAt: Date.now(),
    });
    world.entries = [
      ...world.entries.filter(
        (e) => e.key !== body.key || e.target.join() !== body.target.join(),
      ),
      made,
    ];
    return json({ created: { id: made.id } });
  };
  return { world, respond };
}
