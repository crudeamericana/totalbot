import { expect, it } from "vitest";

it.skipIf(process.env.ZIPBOT_RUN_NATIVE_STORE_SMOKE !== "1")(
  "uses actual private PostgreSQL and Valkey for locks, persisted routine state and duplicate dispatch",
  async () => {
    for (const value of [process.env.DATABASE_URL, process.env.REDIS_URL]) {
      expect(new URL(value ?? "").hostname).toBe("127.0.0.1");
    }
    const { db } = await import("~/server/db");
    const { redis } = await import("~/server/clients/redis");
    const { runRoutine } = await import("~/server/routines/run-routine");
    const botId = process.env.ZIPBOT_FIXTURE_BOT_ID;
    expect(botId).toMatch(/^[A-Za-z0-9_-]{10,100}$/);
    if (!botId) throw Error("Missing isolated fixture bot");
    const bot = await db.bot.findUnique({
      where: { id: botId },
      include: { owner: true },
    });
    expect(bot?.owner.email).toBe("mac-zipbot-fixture@example.invalid");
    const lock = "zipbot:private-mac-fixture-lock";
    expect(await redis.setIfAbsent(lock, "first", 30000)).toBe(true);
    expect(await redis.setIfAbsent(lock, "second", 30000)).toBe(false);
    expect(await redis.deleteIfEquals(lock, "second")).toBe(false);
    expect(await redis.expireIfEquals(lock, "first", 30000)).toBe(true);
    expect(await redis.deleteIfEquals(lock, "first")).toBe(true);
    expect(
      await redis.incrementWithExpiry("zipbot:private-mac-counter", 30000),
    ).toBe(1);
    expect(
      await redis.incrementWithExpiry("zipbot:private-mac-counter", 30000),
    ).toBe(2);
    await redis.setWithExpiry(
      "zipbot:private-mac-persistence",
      "fixture-persistent",
      86400000,
    );
    const routine = await db.routine.create({
      data: {
        botId,
        name: "Mac fixture routine",
        cron: "0 9 * * *",
        timezone: "UTC",
        prompt: "Reply exactly with ZIPBOT-MAC-ROUTINE. No tools.",
        enabled: true,
        nextRunAt: new Date(Date.now() - 1000),
        outputChannels: [],
      },
    });
    const deadline = Date.now() + 240_000;
    let message:
      { routineId: string; dueAt: string; claimedAt: string } | undefined;
    while (Date.now() < deadline) {
      const dispatch = await db.localRoutineDispatch.findFirst({
        where: { routineId: routine.id },
      });
      if (dispatch?.state === "done") {
        message = {
          routineId: routine.id,
          dueAt: dispatch.dueAt.toISOString(),
          claimedAt: dispatch.claimedAt.toISOString(),
        };
        break;
      }
      if (dispatch?.state === "interrupted")
        throw Error("Local scheduler was interrupted");
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    if (!message)
      throw Error(
        "Actual local web scheduler did not complete the due routine",
      );
    expect(
      await runRoutine(message, { db, store: redis, now: new Date() }),
    ).toBe("duplicate");
    const runs = await db.run.findMany({
      where: { source: "routine", sourceId: routine.id },
    });
    expect(runs).toHaveLength(1);
    expect(runs[0]?.status).toBe("succeeded");
    await db.routine.update({
      where: { id: routine.id },
      data: { enabled: false, nextRunAt: null },
    });
    await db.$disconnect();
  },
  300000,
);
