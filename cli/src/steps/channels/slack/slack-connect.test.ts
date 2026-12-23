import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSetupState } from "../../../state/setup-state.ts";
import { cleanTempDirs } from "../../github/github-test-helpers.ts";
import { slackSetup } from "./slack-setup.ts";
import { apiKey, freshWorld, slackContext } from "./slack-test-helpers.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  cleanTempDirs();
});

async function firstRun() {
  const world = freshWorld();
  const run = await slackContext({ world });
  await slackSetup.provision(run.context);
  return { world, dir: run.dir };
}

describe("slackSetup.connect", () => {
  it("is already done when the subscription has the production address", async () => {
    const first = await firstRun();
    const { world } = first;
    const again = await slackContext({ world, dir: first.dir });
    await slackSetup.connect(again.context);

    expect(again.writes()).toEqual([]);
    expect(again.logged.lines).toContain("✓ Composio webhook: already done");
  });

  it("moves the subscription when the address changed", async () => {
    const first = await firstRun();
    const { world } = first;
    const again = await slackContext({ world, dir: first.dir });
    const moved = "https://my-bot-two.vercel.app";
    await slackSetup.connect({
      ...again.context,
      vercel: { ...again.context.vercel, productionUrl: moved },
    });

    expect(again.writes().map((call) => [call.method, call.body])).toEqual([
      ["PATCH", { webhook_url: `${moved}/api/composio/triggers` }],
    ]);
    expect(world.subscriptions[0]?.webhook_url).toBe(
      `${moved}/api/composio/triggers`,
    );
    expect(again.logged.lines).toContain(
      `Composio now sends Slack messages to ${moved}/api/composio/triggers.`,
    );
  });

  it("stops when the subscription is gone", async () => {
    const first = await firstRun();
    const { world } = first;
    world.subscriptions = [];
    const again = await slackContext({ world, dir: first.dir });
    const error = await slackSetup.connect(again.context).then(
      () => expect.unreachable("expected a failure"),
      (caught: Error) => caught,
    );

    expect(error.message).toBe("Composio no longer has the bot's webhook");
  });

  it("stops when the recorded subscription now points at another bot", async () => {
    const first = await firstRun();
    const { world } = first;
    const otherBot = "https://other-bot.vercel.app/api/composio/triggers";
    for (const subscription of world.subscriptions)
      subscription.webhook_url = otherBot;
    const again = await slackContext({ world, dir: first.dir });
    const stop = `This Composio project already sends its webhooks to ${otherBot}. Use a Composio project of its own for this bot (new key in the keys step), or delete that subscription.`;

    const provisioned = await slackSetup.provision(again.context).then(
      () => expect.unreachable("expected a failure"),
      (caught: Error) => caught,
    );
    const connected = await slackSetup.connect(again.context).then(
      () => expect.unreachable("expected a failure"),
      (caught: Error) => caught,
    );

    expect(provisioned.message).toBe(stop);
    expect(connected.message).toBe(stop);
    expect(again.writes()).toEqual([]);
    expect(world.subscriptions[0]?.webhook_url).toBe(otherBot);
  });

  it("repoints the recorded subscription at this bot's old address", async () => {
    const first = await firstRun();
    const { world } = first;
    const moved = "https://my-bot-two.vercel.app";
    const again = await slackContext({
      world,
      dir: first.dir,
      existingEnv: {
        COMPOSIO_API_KEY: apiKey,
        COMPOSIO_SLACK_AUTH_CONFIG_ID: "ac_1",
        COMPOSIO_WEBHOOK_SECRET: "test-webhook-secret-2",
      },
    });
    const context = {
      ...again.context,
      vercel: { ...again.context.vercel, productionUrl: moved },
    };
    const provisioned = await slackSetup.provision(context);
    expect(provisioned.changed).toBe(false);
    expect(again.writes()).toEqual([]);

    await slackSetup.connect(context);
    expect(again.writes().map((call) => call.method)).toEqual(["PATCH"]);
    expect(world.subscriptions[0]?.webhook_url).toBe(
      `${moved}/api/composio/triggers`,
    );
    const record = (
      await loadSetupState(first.dir, "webhooks")
    )?.resources.find((r) => r.kind === "composioWebhook");
    expect(record?.url).toBe(`${moved}/api/composio/triggers`);
  });
});
