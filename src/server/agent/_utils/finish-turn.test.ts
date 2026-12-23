import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { finishTurn } from "~/server/agent/_utils/finish-turn";
import { createAgentTest } from "~/server/testing/agent-test";

const agentTest = await createAgentTest();
const { db, botId, threadId } = agentTest;

beforeEach(agentTest.seed);

afterAll(async () => {
  await agentTest.close();
});

describe("finishTurn", () => {
  it("keeps the stop sentence first, then the delivery sentences", async () => {
    const run = await db.run.create({
      data: { botId, source: "routine", sourceId: "r", status: "running" },
    });
    await finishTurn(db, {
      runId: run.id,
      threadId,
      channel: null,
      botId,
      responseMessage: { id: "m", role: "assistant", parts: [] },
      failureMessage: "This reply was stopped before it finished.",
      deliveryFailure: "Couldn't send to Slack. Reconnect it in Settings.",
    });
    const saved = await db.run.findUniqueOrThrow({ where: { id: run.id } });
    expect(saved).toMatchObject({
      status: "failed",
      error:
        "This reply was stopped before it finished. Couldn't send to Slack. Reconnect it in Settings.",
    });
  });
});
