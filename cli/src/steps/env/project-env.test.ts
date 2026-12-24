import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { SetupError } from "../../errors.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { publicAnswersFixture } from "../../answers/_utils/public-answers.fixture.ts";
import type { Answers } from "../../answers/answers-schema.ts";
import { moduleKinds } from "../../prune/module-manifest.ts";
import { readKindModules } from "../../prune/_utils/read-kind-modules.ts";
import { selectedModuleIds, type Selection } from "../../prune/selection.ts";
import { loadSetupState, saveAnswers } from "../../state/setup-state.ts";
import {
  cleanTempDirs,
  fakeLog,
  json,
  stubGithub as stubFetch,
  tempDir,
  type Call,
} from "../github/github-test-helpers.ts";
import { failure } from "../vercel/vercel-test-helpers.ts";
import {
  envEntry,
  fakeVercelEnv,
  type FakeEnvEntry,
} from "./fake-vercel-env.ts";
import { buildProjectEnv, setProjectEnv } from "./project-env.ts";

vi.mock("../../clis/machine.ts", async () => ({
  realMachine: (
    await import("../../clis/cli-test-helpers.ts")
  ).fetchBridgeMachine(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  cleanTempDirs();
});

const templateRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const answers: Answers = {
  ...publicAnswersFixture,
  database: { kind: "marketplace" },
  redis: { kind: "marketplace" },
};
const input = {
  answers,
  stores: { projectEnv: {} },
  keys: { COMPOSIO_API_KEY: "ck-composio-key" },
  productionUrl: "https://my-bot.vercel.app",
};

function templateServerKeys() {
  const source = readFileSync(join(templateRoot, "src/env.js"), "utf8");
  const block = /const serverSchema = \{\n([\s\S]*?)\n\};/.exec(source)?.[1];
  if (block === undefined)
    throw new SetupError({
      step: "env",
      userMessage: "serverSchema not found in src/env.js",
      why: "The template's env schema moved.",
      fix: "Update this test.",
    });
  return parseSchemaEntries(block);
}

function parseSchemaEntries(block: string) {
  const code = block
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");
  return code.split(/\n(?=  [A-Z][A-Z0-9_]*:)/).map((entry) => ({
    key: /^ {2}([A-Z][A-Z0-9_]*):/.exec(entry)?.[1] ?? "",
    required: !/\.optional\(\)|\.default\(/.test(entry),
  }));
}

describe("parseSchemaEntries", () => {
  it("ignores comment lines, so a comment never changes whether a key is required", () => {
    const block = [
      "  FIRST: z.string(),",
      "  // Optional in dev: .optional() and .default(1) are discussed here.",
      "  SECOND: z.string().min(1),",
      "  THIRD: z.string().optional(),",
    ].join("\n");
    expect(parseSchemaEntries(block)).toEqual([
      { key: "FIRST", required: true },
      { key: "SECOND", required: true },
      { key: "THIRD", required: false },
    ]);
  });
});

function removedModuleEnv(selection: Selection) {
  const kept = selectedModuleIds(selection);
  return moduleKinds.flatMap((kind) =>
    readKindModules(templateRoot, kind)
      .modules.filter(({ id }) => !kept[kind].includes(id))
      .flatMap(({ env }) => env.map(({ name }) => name)),
  );
}

describe("buildProjectEnv", () => {
  it("covers the template's required server keys, minus the gateway key, system variables and pruned modules' keys", () => {
    const env = buildProjectEnv(input);
    const removed = removedModuleEnv(answers.selection);
    const schema = templateServerKeys();
    const required = schema
      .filter(
        ({ key, required: isRequired }) =>
          isRequired &&
          key !== "AI_GATEWAY_API_KEY" &&
          !key.startsWith("VERCEL_") &&
          !removed.includes(key),
      )
      .map(({ key }) => key);
    expect(required.length).toBeGreaterThan(0);
    const provided = ["DATABASE_URL", "REDIS_URL"];
    expect(Object.keys(env)).not.toContain("DATABASE_URL");
    expect(Object.keys(env)).not.toContain("REDIS_URL");
    expect([...Object.keys(env), ...provided]).toEqual(
      expect.arrayContaining(required),
    );
    const all = schema.map(({ key }) => key);
    expect(all).toEqual(expect.arrayContaining(Object.keys(env)));
    expect(
      Object.keys(env)
        .filter((key) => !required.includes(key))
        .sort(),
    ).toEqual(["BOTSTACK_DEFAULT_MODEL", "COMPOSIO_API_KEY"]);
  });

  it("can omit the optional Composio key when no apps are configured", () => {
    const env = buildProjectEnv({ ...input, keys: {} });
    expect(env).not.toHaveProperty("COMPOSIO_API_KEY");
  });

  it("maps each input to its variable", () => {
    const env = buildProjectEnv(input);
    expect(env).toMatchObject({
      BETTER_AUTH_URL: "https://my-bot.vercel.app",
      BOTSTACK_DEFAULT_MODEL: "anthropic/claude-opus-5.5",
      COMPOSIO_API_KEY: "ck-composio-key",
    });
    expect(env.BETTER_AUTH_SECRET).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("sets the store variables the stores step asked for, such as REDIS_URL read from KV_URL", () => {
    const redisUrl = "rediss://default:FAKE-password@redis.example.com:6379";
    const env = buildProjectEnv({
      ...input,
      stores: { projectEnv: { REDIS_URL: redisUrl } },
    });
    expect(env.REDIS_URL).toBe(redisUrl);
    expect(env).not.toHaveProperty("DATABASE_URL");
  });
});

function stubProject(existing: FakeEnvEntry[], upsertStatus = 200) {
  const vercel = fakeVercelEnv(existing);
  return stubFetch((call) =>
    call.method === "POST" && upsertStatus !== 200
      ? json({ error: "bad" }, { status: upsertStatus })
      : vercel.respond(call),
  );
}

async function run(existing: FakeEnvEntry[], env = buildProjectEnv(input)) {
  const dir = tempDir("botstack-env-");
  await saveAnswers(dir, publicAnswersFixture);
  const { log, secrets } = fakeLog();
  const calls = stubProject(existing);
  const result = await setProjectEnv({
    dir,
    teamId: "team_1",
    projectId: "prj_1",
    env,
    log,
  });
  return { dir, calls, secrets, env, result };
}

const upsertBodySchema = z.looseObject({ key: z.string(), value: z.string() });

const upserts = (calls: Call[]) =>
  calls
    .filter((call) => call.method === "POST")
    .map((call) => ({
      url: new URL(call.url),
      body: upsertBodySchema.parse(JSON.parse(call.body ?? "{}")),
    }));

describe("setProjectEnv", () => {
  it("writes the wizard's setup code as sensitive and never replaces an existing code", async () => {
    vi.stubEnv("ZIPBOT_SIGNUP_CODE","fixture".padEnd(43,"x"));
    const first=await run([]);
    expect(upserts(first.calls).find(c=>c.body.key==="ZIPBOT_SIGNUP_CODE")?.body).toMatchObject({type:"sensitive",value:"fixture".padEnd(43,"x")});
    const second=await run([envEntry("ZIPBOT_SIGNUP_CODE","",{type:"sensitive"})]);
    expect(upserts(second.calls).some(c=>c.body.key==="ZIPBOT_SIGNUP_CODE")).toBe(false);
  });
  it("upserts every variable as encrypted for production and preview, then completes the env step", async () => {
    const { dir, calls, env } = await run([]);
    const posts = upserts(calls);
    expect(posts.map(({ body }) => body.key).sort()).toEqual(
      Object.keys(env).sort(),
    );
    for (const { url, body } of posts) {
      expect(url.searchParams.get("upsert")).toBe("true");
      expect(url.searchParams.get("teamId")).toBe("team_1");
      expect(body).toMatchObject({
        type: "encrypted",
        target: ["production", "preview"],
        value: env[String(body.key)],
      });
    }
    expect((await loadSetupState(dir, "env"))?.completedSteps).toContain("env");
  });

  it("registers every value as a secret before any request", async () => {
    const dir = tempDir("botstack-env-");
    await saveAnswers(dir, publicAnswersFixture);
    const { log, secrets } = fakeLog();
    const env = buildProjectEnv(input);
    const seenAtFirstCall: number[] = [];
    stubFetch(() => {
      seenAtFirstCall.push(secrets.length);
      return json({ envs: [] });
    });
    await setProjectEnv({
      dir,
      teamId: "team_1",
      projectId: "prj_1",
      env,
      log,
    });
    expect(seenAtFirstCall[0]).toBe(Object.keys(env).length);
    expect(secrets).toEqual(expect.arrayContaining(Object.values(env)));
  });

  it("never overwrites a sensitive variable, and says which it skipped", async () => {
    const dir = tempDir("botstack-env-");
    await saveAnswers(dir, publicAnswersFixture);
    const { log, lines } = fakeLog();
    const calls = stubProject([
      envEntry("DATABASE_URL", "", { type: "sensitive" }),
      envEntry("COMPOSIO_API_KEY", "", { type: "sensitive" }),
    ]);
    await setProjectEnv({
      dir,
      teamId: "team_1",
      projectId: "prj_1",
      env: { ...buildProjectEnv(input), DATABASE_URL: "postgres://mine" },
      log,
    });
    const keys = upserts(calls).map(({ body }) => body.key);
    expect(keys).not.toContain("DATABASE_URL");
    expect(keys).not.toContain("COMPOSIO_API_KEY");
    expect(keys).toContain("BETTER_AUTH_URL");
    expect(lines.join("\n")).toContain("COMPOSIO_API_KEY");
  });

  it("overwrites a variable the user set themselves", async () => {
    const { calls } = await run([envEntry("BETTER_AUTH_URL", "https://old")]);
    expect(upserts(calls).map(({ body }) => body.key)).toContain(
      "BETTER_AUTH_URL",
    );
  });

  it("keeps the existing BETTER_AUTH_SECRET when Vercel gives it back, and writes nothing for it", async () => {
    const { calls, secrets } = await run([
      envEntry("BETTER_AUTH_SECRET", "existing-secret-".padEnd(43, "x")),
    ]);
    expect(upserts(calls).map(({ body }) => body.key)).not.toContain(
      "BETTER_AUTH_SECRET",
    );
    expect(secrets).toContain("existing-secret-".padEnd(43, "x"));
    expect(calls.find((c) => c.method === "GET")?.url).toContain(
      "decrypt=false",
    );
    expect(calls.map((c) => new URL(c.url).pathname)).toContain(
      "/v1/projects/prj_1/env/env_BETTER_AUTH_SECRET_production_preview",
    );
  });

  it("keeps an existing TELEGRAM_WEBHOOK_SECRET and never writes a new one over it", async () => {
    const { calls } = await run(
      [envEntry("TELEGRAM_WEBHOOK_SECRET", "old-telegram-secret")],
      { ...buildProjectEnv(input), TELEGRAM_WEBHOOK_SECRET: "new-secret" },
    );
    expect(upserts(calls).map(({ body }) => body.key)).not.toContain(
      "TELEGRAM_WEBHOOK_SECRET",
    );
  });

  it("writes a generated TELEGRAM_WEBHOOK_SECRET when none exists, and reports a change", async () => {
    const { calls, result } = await run([], {
      ...buildProjectEnv(input),
      TELEGRAM_WEBHOOK_SECRET: "first-secret",
    });
    expect(result.changed).toBe(true);
    expect(
      upserts(calls).find(({ body }) => body.key === "TELEGRAM_WEBHOOK_SECRET")
        ?.body.value,
    ).toBe("first-secret");
  });

  it("writes nothing and reports no change when every value is already on Vercel", async () => {
    const dir = tempDir("botstack-env-");
    await saveAnswers(dir, publicAnswersFixture);
    const { log } = fakeLog();
    const env = buildProjectEnv(input);
    const calls = stubProject(
      Object.entries(env).map(([key, value]) => envEntry(key, value)),
    );
    const result = await setProjectEnv({
      dir,
      teamId: "team_1",
      projectId: "prj_1",
      env,
      log,
    });
    expect(upserts(calls)).toEqual([]);
    expect(result).toEqual({ changed: false });
  });

  it("writes only the given subset early, leaving every other variable as it was, and the env step then writes only the rest", async () => {
    const dir = tempDir("botstack-env-");
    await saveAnswers(dir, publicAnswersFixture);
    const { log } = fakeLog();
    const others = [
      envEntry("DATABASE_URL", "postgres://mine"),
      envEntry("SOMETHING_ELSE", "theirs", { target: ["preview"] }),
      envEntry("THEIR_SENSITIVE", "", { type: "sensitive" }),
    ];
    const vercel = fakeVercelEnv(others);
    stubFetch(vercel.respond);
    const write = (env: Record<string, string>, completesStep?: boolean) =>
      setProjectEnv({
        dir,
        teamId: "team_1",
        projectId: "prj_1",
        env,
        log,
        completesStep,
      });

    const early = await write({ COMPOSIO_API_KEY: "ck-composio-key" }, false);
    expect(early.changed).toBe(true);
    expect(vercel.world.writes).toEqual(["COMPOSIO_API_KEY"]);
    expect(vercel.world.entries.slice(0, others.length)).toEqual(others);
    expect(
      (await loadSetupState(dir, "env"))?.completedSteps ?? [],
    ).not.toContain("env");

    const env = buildProjectEnv(input);
    expect((await write(env)).changed).toBe(true);
    expect(vercel.world.writes.slice(1)).not.toContain("COMPOSIO_API_KEY");
    expect(vercel.world.entries.slice(0, others.length)).toEqual(others);

    const writes = vercel.world.writes.length;
    expect(await write(env)).toEqual({ changed: false });
    expect(vercel.world.writes).toHaveLength(writes);
  });

  it("writes a variable whose equal value exists only for preview", async () => {
    const { calls } = await run([
      envEntry("BETTER_AUTH_URL", "https://my-bot.vercel.app", {
        target: ["preview"],
      }),
    ]);
    expect(upserts(calls).map(({ body }) => body.key)).toContain(
      "BETTER_AUTH_URL",
    );
  });

  it("writes a variable whose equal value exists only for production, so preview gets it", async () => {
    const { calls } = await run([
      envEntry("BETTER_AUTH_URL", "https://my-bot.vercel.app", {
        target: ["production"],
      }),
    ]);
    expect(upserts(calls).map(({ body }) => body.key)).toContain(
      "BETTER_AUTH_URL",
    );
  });

  it("does not adopt a preview-only BETTER_AUTH_SECRET, so production gets one", async () => {
    const { calls } = await run([
      envEntry("BETTER_AUTH_SECRET", "preview-secret-".padEnd(43, "x"), {
        target: ["preview"],
      }),
    ]);
    const post = upserts(calls).find(
      ({ body }) => body.key === "BETTER_AUTH_SECRET",
    );
    expect(post).toBeDefined();
    expect(post?.body.value).not.toBe("preview-secret-".padEnd(43, "x"));
  });

  it("does not trust a value Vercel did not decrypt", async () => {
    const dir = tempDir("botstack-env-");
    await saveAnswers(dir, publicAnswersFixture);
    const { log } = fakeLog();
    const vercel = fakeVercelEnv([
      envEntry("BETTER_AUTH_SECRET", "existing-secret-".padEnd(43, "x")),
    ]);
    const calls = stubFetch((call) =>
      call.url.includes("/v1/")
        ? json({ decrypted: false, value: "ciphertext-blob" })
        : vercel.respond(call),
    );
    await setProjectEnv({
      dir,
      teamId: "team_1",
      projectId: "prj_1",
      env: buildProjectEnv(input),
      log,
    });
    expect(upserts(calls).map(({ body }) => body.key)).not.toContain(
      "BETTER_AUTH_SECRET",
    );
  });

  it("prefers the production entry when a key is listed once per target", async () => {
    const { calls } = await run([
      envEntry("BETTER_AUTH_SECRET", "preview-secret-".padEnd(43, "x"), {
        target: ["preview"],
      }),
      envEntry("BETTER_AUTH_SECRET", "production-secret-".padEnd(43, "x"), {
        target: ["production"],
      }),
    ]);
    expect(
      upserts(calls).find(({ body }) => body.key === "BETTER_AUTH_SECRET")?.body
        .value,
    ).toBe("production-secret-".padEnd(43, "x"));
  });

  it.each([401, 403, 404])(
    "turns a %i when listing the variables into a setup error",
    async (status) => {
      const dir = tempDir("botstack-env-");
      await saveAnswers(dir, publicAnswersFixture);
      const { log } = fakeLog();
      stubFetch(() => new Response("body-secret", { status }));
      const error = await failure(
        setProjectEnv({
          dir,
          teamId: "team_1",
          projectId: "prj_1",
          env: buildProjectEnv(input),
          log,
        }),
      );
      expect(error.step).toBe("env");
      expect(error.userMessage).toBe(
        "Vercel wouldn't list the project's environment variables",
      );
      expect(error.why).toContain(String(status));
      expect(JSON.stringify([error.cause, String(error.cause)])).not.toContain(
        "body-secret",
      );
    },
  );

  it("keeps a BETTER_AUTH_SECRET it cannot read by not touching it", async () => {
    const { calls } = await run([
      envEntry("BETTER_AUTH_SECRET", "", { type: "sensitive" }),
    ]);
    expect(upserts(calls).map(({ body }) => body.key)).not.toContain(
      "BETTER_AUTH_SECRET",
    );
  });

  it("keeps every value out of the error when Vercel refuses a variable", async () => {
    const dir = tempDir("botstack-env-");
    await saveAnswers(dir, publicAnswersFixture);
    const { log } = fakeLog();
    stubProject([], 400);
    const env = buildProjectEnv(input);
    const error = await failure(
      setProjectEnv({
        dir,
        teamId: "team_1",
        projectId: "prj_1",
        env,
        log,
      }),
    );
    const everything = JSON.stringify([
      error.userMessage,
      error.why,
      error.fix,
      error.cause,
      String(error.cause),
    ]);
    for (const value of [...Object.values(env), "vercel-token"])
      expect(everything).not.toContain(value);
    expect(error.step).toBe("env");
    expect((await loadSetupState(dir, "env"))?.completedSteps).not.toContain(
      "env",
    );
  });
});
