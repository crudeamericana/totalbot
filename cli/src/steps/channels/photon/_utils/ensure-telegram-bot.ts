import { z } from "zod";
import { SetupError } from "../../../../errors.ts";
import { recordCreated, recordIntent } from "../../../../state/setup-state.ts";
import type { ChannelContext } from "../../channel-setup.ts";
import { callPhoton } from "./call-photon.ts";
import { photonToken } from "./photon-token.ts";
import { startTelegramBot } from "./start-telegram-bot.ts";
import { telegramBotSchema } from "./telegram-schemas.ts";
import { waitForTelegramBot } from "./wait-for-telegram-bot.ts";

const listSchema = z.looseObject({ resources: z.array(telegramBotSchema) });

const steps =
  "Open the link below on your phone (send it to yourself, for example by email or a note), then in the Telegram app tap Start, then Create bot. Telegram Web can't finish this step.";

/**
 * The project's Telegram bot: an active one if Photon lists it, else Photon's bot setup, which the person finishes in Telegram while setup waits.
 * Starting continues a setup already in progress rather than starting another, so a stopped wait picks up on the re-run.
 */
export async function ensureTelegramBot(
  ctx: ChannelContext,
  projectId: string,
): Promise<{ username: string; created: boolean }> {
  const { dir, machine } = ctx;
  const token = photonToken(ctx);
  const name = `${ctx.projectName}-telegram`;
  const done = async (
    bot: z.infer<typeof telegramBotSchema>,
    created: boolean,
  ) => {
    const username = bot.detail.username;
    if (username === undefined)
      throw new SetupError({
        step: "channels",
        userMessage: "Photon didn't say the Telegram bot's username",
        why: "Setup needs the username for the link in Settings.",
        fix: "Report it at https://github.com/crudeamericana/totalbot/issues.",
      });
    await recordCreated(dir, "channels", "telegramBot", name, bot.id);
    return { username, created };
  };
  const notYet = (why: string, cause?: Error) =>
    new SetupError({
      step: "channels",
      userMessage: "The Telegram bot isn't set up yet",
      why,
      fix: "Open the same link on your phone and tap Create bot.",
      nextCommand: "resume",
      cause,
    });

  const listed = await callPhoton({
    token,
    method: "GET",
    path: `/v1/projects/${encodeURIComponent(projectId)}/platforms/resources?type=telegram_bot&state=unallocated,active&pageSize=10`,
    schema: listSchema,
    step: "channels",
  });
  const active = listed.resources.find((r) => r.state === "active");
  if (active !== undefined) return done(active, false);

  if (ctx.yes && machine.isTerminal !== true)
    throw new SetupError({
      step: "channels",
      userMessage: "The Telegram bot needs you to finish it on your phone",
      why: "Setup is running with --yes and no terminal, so nobody is there to open the link and tap Create bot.",
      fix: "Run setup in a terminal, without --yes, to finish Telegram.",
      nextCommand: "resume",
    });
  await recordIntent(dir, "channels", "telegramBot", name);
  const started = await startTelegramBot(token, projectId);
  if (started.resource !== undefined) return done(started.resource, true);
  const link = started.operation.detail?.setupUrl;
  if (link === undefined)
    throw new SetupError({
      step: "channels",
      userMessage: "Photon didn't send a Telegram setup link",
      why: "Setup asked Photon to start the Telegram bot setup and got no link back.",
      fix: "Try again in a minute.",
      nextCommand: "resume",
    });
  ctx.log.info(steps);
  ctx.log.info(link);
  ctx.log.info(
    "Waiting up to 60 minutes. Press Ctrl-C to stop; run setup again to continue.",
  );
  const finished = await waitForTelegramBot(
    token,
    projectId,
    started.operation.operationId,
  ).catch((cause: Error) => {
    throw notYet(
      `${cause instanceof SetupError ? `${cause.why} ` : ""}Setup stopped waiting before the bot was made in Telegram; Photon keeps the setup open.`,
      cause,
    );
  });
  if (finished === undefined)
    throw notYet(
      "Setup stopped waiting after 60 minutes, before the bot was made in Telegram; Photon keeps the setup open.",
    );
  if (finished.resource === undefined)
    throw new SetupError({
      step: "channels",
      userMessage: "The Telegram bot isn't set up yet",
      why: `Photon ended the bot setup as ${finished.operation.state}, without a bot.`,
      fix: "Run setup again to start a new Telegram bot setup.",
      nextCommand: "resume",
    });
  return done(finished.resource, true);
}
