import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { catchToolErrors } from "~/server/agent/_utils/catch-tool-errors";
import { createRateLimiter } from "~/server/clients/rate-limit";
import { routineTools } from "~/server/routines/routine-tools";
import { createAgentTest } from "~/server/testing/agent-test";
import { createFakeRedis } from "~/server/testing/fake-redis";

const agentTest = await createAgentTest();
const { db, botId, ownerId } = agentTest;
const now = new Date("2027-01-01T07:00:00.000Z");
const options = { toolCallId: "t", messages: [], context: {} };
const base = {
  name: "Morning",
  cron: "0 8 * * *",
  timezone: "UTC",
  prompt: "Summarize my day",
  output: null,
};

const toolsFor = (id = botId) => {
  const limiter = createRateLimiter(createFakeRedis().store);
  return catchToolErrors(
    routineTools({
      db,
      bot: { id, ownerId },
      enforceRateLimit: limiter.enforceRateLimit,
      now: () => now,
    }),
  );
};

// A method signature, so the ToolSet's `never` input accepts the plain objects a model would send.
type Runnable = {
  execute?(input: object, runOptions: typeof options): PromiseLike<object>;
};

const call = async (name: string, input: object, tools = toolsFor()) => {
  const runnable: Runnable | undefined = tools[name];
  return runnable?.execute?.(input, options);
};

beforeEach(async () => {
  await agentTest.seed();
});

afterAll(async () => {
  await agentTest.close();
});

describe("routine tools", () => {
  it("creates a routine with its next run and says runs start late", async () => {
    const result = await call("create_routine", base);
    expect(result).toMatchObject({
      ok: true,
      routine: { name: "Morning", schedule: "Every day at 8:00", output: null },
      note: "Runs start up to 15 minutes after the set time.",
    });
    const row = await db.routine.findFirstOrThrow();
    expect(row.nextRunAt).toEqual(new Date("2027-01-01T08:00:00.000Z"));
  });

  it("charges routine-create and stops at the 21st", async () => {
    const tools = toolsFor();
    const results = await Promise.all(
      Array.from({ length: 20 }, () => call("create_routine", base, tools)),
    );
    expect(
      results.every((result) => result && "ok" in result && result.ok === true),
    ).toBe(true);
    const result = await call("create_routine", base, tools);
    expect(result).toMatchObject({ ok: false });
    expect(await db.routine.count()).toBe(20);
  });

  it("refuses a schedule under 15 minutes apart", async () => {
    expect(
      await call("create_routine", { ...base, cron: "*/5 * * * *" }),
    ).toEqual({
      ok: false,
      message: "Routines can run every 15 minutes at most.",
    });
    expect(await db.routine.count()).toBe(0);
  });

  it("refuses an output channel the owner has not linked", async () => {
    const result = await call("create_routine", {
      ...base,
      output: { format: "A list", channels: ["telegram"] },
    });
    expect(result).toMatchObject({
      ok: false,
      message: "You haven't connected Telegram. Connect it in Settings first.",
    });
    await db.channelLink.create({
      data: { ownerId, channel: "telegram", externalId: "1" },
    });
    const linked = await call("create_routine", {
      ...base,
      output: { format: "A list", channels: ["telegram"] },
    });
    expect(linked).toMatchObject({
      ok: true,
      routine: { output: { format: "A list", channels: ["telegram"] } },
    });
  });

  it("recomputes the next run when the schedule changes", async () => {
    await call("create_routine", base);
    const { id } = await db.routine.findFirstOrThrow();
    await call("update_routine", { id, cron: "0 9 * * *" });
    const row = await db.routine.findFirstOrThrow();
    expect(row.cron).toBe("0 9 * * *");
    expect(row.nextRunAt).toEqual(new Date("2027-01-01T09:00:00.000Z"));
  });

  it("clears the output when update passes null", async () => {
    await call("create_routine", {
      ...base,
      output: { format: "A list", channels: [] },
    });
    const { id } = await db.routine.findFirstOrThrow();
    await call("update_routine", { id, output: null });
    expect(await db.routine.findFirstOrThrow()).toMatchObject({
      outputFormat: null,
      outputChannels: [],
    });
  });

  it("does not find another bot's routine to update or delete", async () => {
    await db.bot.create({
      data: {
        id: "bot-2",
        ownerId,
        name: "Other",
        nameKey: "other",
        palette: "teal",
        shape: "ghost",
      },
    });
    await call("create_routine", base, toolsFor("bot-2"));
    const { id } = await db.routine.findFirstOrThrow();
    const message = "We couldn't find that routine.";
    expect(await call("update_routine", { id, name: "X" })).toMatchObject({
      ok: false,
      message,
    });
    expect(await call("delete_routine", { id })).toMatchObject({
      ok: false,
      message,
    });
    expect(await db.routine.count()).toBe(1);
  });

  it("deletes a routine and its Runs", async () => {
    await call("create_routine", base);
    const { id } = await db.routine.findFirstOrThrow();
    await db.run.create({
      data: {
        botId,
        source: "routine",
        sourceId: id,
        status: "succeeded",
      },
    });
    expect(await call("delete_routine", { id })).toEqual({ ok: true, id });
    expect(await db.routine.count()).toBe(0);
    expect(await db.run.count()).toBe(0);
  });

  it("refuses to delete while a Run of the routine is running", async () => {
    await call("create_routine", base);
    const { id } = await db.routine.findFirstOrThrow();
    await db.run.create({
      data: {
        botId,
        source: "routine",
        sourceId: id,
        status: "running",
        startedAt: now,
      },
    });
    expect(await call("delete_routine", { id })).toEqual({
      ok: false,
      message: "This routine is running. Try again when it finishes.",
    });
    expect(await db.routine.count()).toBe(1);
  });

  it("lists summaries", async () => {
    await call("create_routine", base);
    const result = await call("list_routines", {});
    expect(result).toMatchObject({
      ok: true,
      routines: [
        { name: "Morning", enabled: true, schedule: "Every day at 8:00" },
      ],
    });
  });

  it("refuses a time zone it does not know", async () => {
    expect(
      await call("create_routine", { ...base, timezone: "Mars/Base" }),
    ).toEqual({
      ok: false,
      message:
        "That isn't a time zone I know. Use a name like America/Toronto.",
    });
  });

  it("refuses an update to an unlinked channel", async () => {
    await call("create_routine", base);
    const { id } = await db.routine.findFirstOrThrow();
    expect(
      await call("update_routine", {
        id,
        output: { format: "A list", channels: ["slack"] },
      }),
    ).toMatchObject({
      ok: false,
      message: "You haven't connected Slack. Connect it in Settings first.",
    });
  });

  it("keeps a disabled routine's next run empty when its cron changes", async () => {
    await call("create_routine", base);
    const { id } = await db.routine.findFirstOrThrow();
    await db.routine.update({
      where: { id },
      data: { enabled: false, nextRunAt: null },
    });
    await call("update_routine", { id, cron: "0 9 * * *" });
    expect(await db.routine.findFirstOrThrow()).toMatchObject({
      cron: "0 9 * * *",
      nextRunAt: null,
    });
  });
});
