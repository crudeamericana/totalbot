import "server-only";
import type { PrismaClient } from "~/generated/prisma/client";
import { effectiveRunStatus } from "~/server/agent/effective-run-status";
const limit = 30;
/** Owner-scoped, bounded, metadata-only dashboard. No writes or provider calls. */
export async function activityOverview(
  db: PrismaClient,
  ownerId: string,
  now = new Date(),
) {
  const [
    main,
    routines,
    triggers,
    runs,
    computerJobs,
    appActions,
    mailActions,
    delegations,
  ] = await Promise.all([
    db.bot.findFirst({
      where: { ownerId, isMain: true },
      select: { id: true },
    }),
    db.routine.findMany({
      where: { bot: { ownerId } },
      select: {
        id: true,
        botId: true,
        name: true,
        enabled: true,
        nextRunAt: true,
        timezone: true,
        outputChannels: true,
        outputFormat: true,
      },
      orderBy: [
        { enabled: "desc" },
        { nextRunAt: { sort: "asc", nulls: "last" } },
      ],
      take: limit,
    }),
    db.triggerSubscription.findMany({
      where: { bot: { ownerId } },
      select: {
        id: true,
        botId: true,
        name: true,
        enabled: true,
        outputChannels: true,
        outputFormat: true,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    db.run.findMany({
      where: { bot: { ownerId }, source: { in: ["routine", "trigger"] } },
      select: {
        id: true,
        botId: true,
        source: true,
        sourceId: true,
        status: true,
        startedAt: true,
        finishedAt: true,
      },
      orderBy: { startedAt: "desc" },
      take: limit,
    }),
    db.totalbotJob.findMany({
      where: { ownerId },
      select: {
        id: true,
        state: true,
        approvalExpires: true,
        leaseExpires: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    db.zipbotAppAction.findMany({
      where: { ownerId },
      select: {
        id: true,
        state: true,
        kind: true,
        expiresAt: true,
        runningDeadline: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    db.zipbotMailAction.findMany({
      where: { ownerId },
      select: {
        id: true,
        state: true,
        expiresAt: true,
        deadline: true,
        createdAt: true,
        sendVersion: true,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    db.zipbotDelegation.findMany({
      where: { ownerId },
      select: {
        id: true,
        state: true,
        specialistName: true,
        deadline: true,
        startedAt: true,
      },
      orderBy: { startedAt: "desc" },
      take: limit,
    }),
  ]);
  const [filePending, appPending, mailPending] = await Promise.all([
    db.totalbotJob.count({
      where: {
        ownerId,
        state: "waiting_approval",
        approvalExpires: { gt: now },
      },
    }),
    db.zipbotAppAction.count({
      where: { ownerId, state: "waiting_approval", expiresAt: { gt: now } },
    }),
    db.zipbotMailAction.count({
      where: { ownerId, state: "waiting_approval", expiresAt: { gt: now } },
    }),
  ]);
  const events = [
    ...runs.map((r) => ({
      id: r.id,
      title:
        r.source === "routine"
          ? (routines.find((x) => x.id === r.sourceId)?.name ??
            "Scheduled routine")
          : (triggers.find((x) => x.id === r.sourceId)?.name ??
            "Connected app trigger"),
      state: effectiveRunStatus(r, now),
      at: r.startedAt,
      href: `/bots/${r.botId}`,
    })),
    ...computerJobs.map((r) => ({
      id: r.id,
      title: "Computer file job",
      state:
        r.state === "waiting_approval" &&
        r.approvalExpires &&
        r.approvalExpires <= now
          ? "expired"
          : r.state,
      at: r.createdAt,
      href: "/computer",
    })),
    ...appActions.map((r) => ({
      id: r.id,
      title:
        r.kind === "calendar_list_events" ? "Calendar events" : "Gmail labels",
      state:
        r.state === "waiting_approval" && r.expiresAt <= now
          ? "expired"
          : r.state === "running" &&
              r.runningDeadline &&
              r.runningDeadline <= now
            ? "failed"
            : r.state,
      at: r.createdAt,
      href: "/app-actions",
    })),
    ...mailActions.map((r) => ({
      id: r.id,
      title: r.sendVersion
        ? r.state === "succeeded"
          ? "Email accepted by provider"
          : "Email draft"
        : "Inbox read",
      state:
        r.state === "waiting_approval" && r.expiresAt <= now
          ? "expired"
          : r.state === "running" && r.deadline && r.deadline <= now
            ? "unconfirmed"
            : r.state,
      at: r.createdAt,
      href: "/mail-approvals",
    })),
    ...delegations.map((r) => ({
      id: r.id,
      title: `Second opinion: ${r.specialistName}`,
      state: r.state === "running" && r.deadline <= now ? "failed" : r.state,
      at: r.startedAt,
      href: "/delegations",
    })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, limit);
  return {
    main,
    routines,
    triggers,
    events,
    filePending,
    appPending,
    mailPending,
  };
}
