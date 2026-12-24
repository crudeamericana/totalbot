import { mailTools } from "~/server/mail-approvals/agent-tools";
import { reserveModelCall } from "~/server/usage/service";
import { delegationTools } from "~/server/delegation/agent-tools";
import { appTools } from "~/server/app-actions/agent-tools";
import { computerTools } from "~/server/computer/agent-tools";
import "server-only";
import { withMemory } from "@bettermemory/core/ai-sdk";
import {
  convertToModelMessages,
  ToolLoopAgent,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { finishTurn } from "~/server/agent/_utils/finish-turn";
import { resolveThreadId } from "~/server/agent/_utils/resolve-thread-id";
import { runFieldsOf } from "~/server/agent/_utils/run-fields-of";
import { closeUnsavedRun } from "~/server/agent/_utils/close-unsaved-run";
import { recordTurnFailure } from "~/server/agent/_utils/record-turn-failure";
import { updateSoulTool } from "~/server/agent/_utils/update-soul-tool";
import { userMessageOf } from "~/server/agent/_utils/user-message-of";
import { db as defaultDb } from "~/server/db";
import { defaultAgentDeps, type AgentDeps } from "~/server/agent/agent-deps";
import { localToolbox } from "~/server/agent/local-toolbox";
import { buildTools } from "~/server/agent/build-tools";
import { TurnStoppedError } from "~/server/agent/errors";
import { modelInputOf } from "~/server/agent/model-input";
import { persistMessages } from "~/server/agent/persist-messages";
import type { RunSource } from "~/server/agent/run-source";
import { reviewDraftTool } from "~/server/agent/tools/review-draft";
import { systemPrompt } from "~/server/agent/system-prompt";
import { log } from "~/server/clients/log";
import { BotBusyError, NotFoundError } from "~/server/errors";
import { memoryIds } from "~/server/identity";
import { createMemoryFiles } from "~/server/memory/memory-files";
import { deliverOutputTool } from "~/server/routines/deliver-output-tool";
import { routineTools } from "~/server/routines/routine-tools";
import { triggerTools } from "~/server/triggers/trigger-tools";
import { memoryPreset } from "~/modules/memory-presets";

/**
 * The only place an agent runs. Returns the AI SDK result plus `runId` (the reply's id), `finished`
 * and `failureMessage` (human copy or null). A turn that cannot start records a failed Run (none if the bot is
 * busy) and throws. Only the last message, the new user one, is saved; `onClaimed` runs once the lock is held.
 */
export const runBotTurn = async (
  input: {
    botId: string;
    messages: UIMessage[];
    source: RunSource;
    abortSignal?: AbortSignal;
    onClaimed?: () => Promise<void> | void;
    /** Runs while the lock is still held, just before it is released, whether the turn succeeded or not. */
    onReleasing?: () => Promise<void> | void;
    /** Runs once the Run exists; a failure after this is noted in the thread under the Run's id. */
    onRunStarted?: (runId: string) => void;
  },
  deps?: AgentDeps,
) => {
  const db = deps?.db ?? defaultDb;
  const bot = await db.bot.findUnique({
    where: { id: input.botId },
    include: { owner: { select: { name: true } } },
  });
  if (bot === null) throw new NotFoundError("bot");
  const agentDeps = deps ?? (await defaultAgentDeps(bot.ownerId));
  const runFields = runFieldsOf(bot.id, input.source);
  const channel =
    input.source.kind === "chat" && input.source.channel !== "web"
      ? input.source.channel
      : null;

  const lock = await agentDeps
    .acquireBotLock(bot)
    .catch(async (error: unknown) => {
      // A busy bot is no new turn: the running one already has its Run.
      if (!(error instanceof BotBusyError))
        await recordTurnFailure(db, { runFields, channel, error });
      throw error;
    });
  const started: { runId?: string; threadId?: string } = {};
  const release = async () => {
    await Promise.resolve()
      .then(input.onReleasing)
      .catch((error: unknown) =>
        log.warn("A turn's release hook failed", {
          botId: bot.id,
          errorName: error instanceof Error ? error.name : "NonErrorFailure",
        }),
      );
    await lock.release();
  };
  try {
    await input.onClaimed?.();
    // The first step is charged here, so a turn over the limit fails before it starts; later steps in prepareStep.
    await agentDeps.enforceRateLimit("model-step", bot.ownerId);
    await reserveModelCall(db, bot.ownerId);
    const lastMessage = input.messages.at(-1);
    const run = await db.run.create({
      data: { ...runFields, status: "running" },
    });
    started.runId = run.id;
    input.onRunStarted?.(run.id);
    const threadId = await resolveThreadId(db, bot, input.source);
    started.threadId = threadId;
    await persistMessages(db, {
      threadId,
      channel,
      speakerBotId: bot.id,
      messages: lastMessage?.role === "user" ? [lastMessage] : [],
    });

    const routine =
      input.source.kind === "routine"
        ? await db.routine.findUnique({
            where: { id: input.source.routineId },
            select: { name: true, outputFormat: true, outputChannels: true },
          })
        : null;
    const trigger =
      input.source.kind === "trigger"
        ? await db.triggerSubscription.findUnique({
            where: { id: input.source.subscriptionId },
            select: { name: true, outputFormat: true, outputChannels: true },
          })
        : null;
    const outputSource = routine ?? trigger;
    const directWeb =
      input.source.kind === "chat" && input.source.channel === "web";
    const compact = agentDeps.compactLocal;
    // An unconfigured integration cannot execute anyway; avoid paying its
    // schema-token cost on the CPU starter. Keep all connected capabilities.
    const optional =
      compact && directWeb && bot.isMain
        ? await Promise.all([
            db.zipbotAgentMail.findUnique({
              where: { ownerId: bot.ownerId },
              select: { ownerId: true },
            }),
            db.bot.count({ where: { ownerId: bot.ownerId, isMain: false } }),
          ])
        : null;
    const memory = await withMemory(agentDeps.memory, {
      ...memoryIds(bot, threadId),
      instructions: systemPrompt({
        botName: bot.name,
        ownerName: bot.owner.name,
        source: input.source,
        routine: routine ?? undefined,
        trigger: trigger ?? undefined,
        memoryPrompt: memoryPreset.prompt,
        compactLocal: Boolean(compact),
      }),
    });
    const deliveryFailures: string[] = [];
    // Only a direct owner chat can prepare a file job. Triggers and routines do not
    // receive the computer tools. The approval endpoint, not the model, authorizes effects.
    const directChat = input.source.kind === "chat";
    const computer = directChat
      ? await db.totalbotComputer.findUnique({
          where: { ownerId: bot.ownerId },
          select: { disabled: true, deviceExpires: true },
        })
      : null;
    const tools = buildTools({
      composio: directChat ? await agentDeps.composioTools(bot.ownerId) : {},
      // The app's update_soul replaces OpenClaw's: it writes SOUL.md for either preset and sets the name and look too.
      memory: directChat
        ? Object.fromEntries(
            Object.entries(memory.tools).filter(
              ([name]) => name !== "update_soul",
            ),
          )
        : {},
      bot: {
        ...(directChat ? { review_draft: reviewDraftTool() } : {}),
        ...(bot.isMain &&
        input.source.kind === "chat" &&
        input.source.channel === "web" &&
        (!compact || optional?.[0])
          ? mailTools(db, bot, run.id)
          : {}),
        ...(bot.isMain &&
        input.source.kind === "chat" &&
        input.source.channel === "web" &&
        (!compact || (optional?.[1] ?? 0) > 0)
          ? delegationTools(agentDeps, bot, run.id, input.abortSignal)
          : {}),
        ...(directWeb && (!compact || compact.appsConfigured)
          ? appTools(db, bot, run.id)
          : {}),
        ...(computer &&
        !computer.disabled &&
        computer.deviceExpires &&
        computer.deviceExpires > new Date()
          ? computerTools(db, bot, run.id)
          : {}),
        ...(directChat
          ? {
              update_soul: updateSoulTool({
                db,
                files: await createMemoryFiles(db),
                bot: { id: bot.id, ownerId: bot.ownerId },
              }),
              ...routineTools({
                db,
                bot,
                enforceRateLimit: agentDeps.enforceRateLimit,
                now: () => new Date(),
              }),
              // Trigger creation and deletion call external services. Until those
              // have typed approval handlers, expose only the list of existing triggers.
              list_triggers: triggerTools({
                db,
                bot,
                enforceRateLimit: agentDeps.enforceRateLimit,
                now: () => new Date(),
              }).list_triggers,
            }
          : {}),
        ...(outputSource?.outputFormat != null &&
          outputSource.outputChannels.length > 0 && {
            deliver_output: deliverOutputTool({
              db,
              bot,
              source: outputSource,
              onDeliveryFailure: (message) => deliveryFailures.push(message),
            }),
          }),
      },
    });

    const lastOwnerText =
      lastMessage?.role === "user"
        ? lastMessage.parts
            .filter((part) => part.type === "text")
            .map((part) => part.text)
            .join("\n")
        : "";
    const toolbox =
      compact && directWeb
        ? localToolbox(tools, Object.keys(memory.tools), lastOwnerText)
        : null;
    const streamFailure: { message: string | null } = { message: null };
    const agent = new ToolLoopAgent({
      model: agentDeps.model,
      maxRetries: 0,
      instructions: memory.instructions,
      tools: toolbox?.tools ?? tools,
      prepareStep: async (step) => {
        if (step.stepNumber > 0) {
          await agentDeps.enforceRateLimit("model-step", bot.ownerId);
          await reserveModelCall(db, bot.ownerId);
        }
        const prepared = await memory.prepareStep(step);
        if (!toolbox) return prepared;
        const active = toolbox.active();
        // Respect any stricter memory-plugin filter; the selector cannot widen it.
        const allowed = prepared?.activeTools;
        return {
          ...prepared,
          activeTools: allowed
            ? active.filter((name) => allowed.includes(name))
            : active,
        };
      },
      onStart: memory.onStart,
      onEnd: async (event) => {
        // Saving the transcript to memory is best effort; the reply already went out.
        await Promise.resolve()
          .then(() => memory.onEnd(event))
          .catch((error: unknown) =>
            log.warn("Memory could not save the turn", {
              runId: run.id,
              errorName:
                error instanceof Error ? error.name : "NonErrorFailure",
            }),
          );
      },
      // Replaces the default, which logs the raw provider error; userMessageOf logs it redacted. The SDK
      // types `error` as unknown, so it becomes human copy here, once, and nothing else holds it.
      onError: ({ error }) => {
        streamFailure.message ??= userMessageOf(error);
      },
    });
    const result = await agent.stream({
      messages: await convertToModelMessages(modelInputOf(input.messages)),
      abortSignal: input.abortSignal,
    });

    const settle: { failureMessage: (message: string | null) => void } = {
      failureMessage: () => undefined,
    };
    const failureMessage = new Promise<string | null>((resolve) => {
      settle.failureMessage = resolve;
    });
    const turnFailure: { message: string | null } = { message: null };
    // Drains a copy of the stream, so the turn finishes and is saved even if the caller stops reading.
    const finished = toUIMessageStream({
      stream: result.stream,
      generateMessageId: () => run.id,
      onEnd: async ({ responseMessage, isAborted }) => {
        turnFailure.message = isAborted
          ? new TurnStoppedError().userMessage
          : streamFailure.message;
        await finishTurn(db, {
          runId: run.id,
          threadId,
          channel,
          botId: bot.id,
          responseMessage,
          failureMessage: turnFailure.message,
          deliveryFailure:
            deliveryFailures.length > 0
              ? [...new Set(deliveryFailures)].join(" ")
              : null,
        });
        // Settled only once saved, so a failed save can still report a failure.
        settle.failureMessage(turnFailure.message);
      },
    })
      .pipeTo(new WritableStream())
      .catch(async (error: unknown) => {
        // Called first so the save error is logged even when the turn's own failure is what gets reported.
        const saveFailure = userMessageOf(error);
        const message = turnFailure.message ?? saveFailure;
        settle.failureMessage(message);
        await closeUnsavedRun(db, run.id, message);
      })
      .finally(() => {
        settle.failureMessage(null);
        return release();
      });
    return Object.assign(result, { runId: run.id, finished, failureMessage });
  } catch (error) {
    await release();
    await recordTurnFailure(db, { runFields, ...started, channel, error });
    throw error;
  }
};
