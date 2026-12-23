import { randomInt } from "node:crypto";
import { z } from "zod";
import { SetupError } from "../../../../errors.ts";
import {
  loadSetupState,
  recordCreated,
  recordIntent,
} from "../../../../state/setup-state.ts";
import type { ChannelContext } from "../../channel-setup.ts";
import { callPhoton } from "./call-photon.ts";
import { photonErrorCode } from "./photon-error-code.ts";
import { photonOrganizationId } from "./photon-organization-id.ts";
import {
  photonProjectSchema,
  type PhotonProject,
} from "./photon-project-schema.ts";
import { photonToken } from "./photon-token.ts";
import { waitForPhotonBilling } from "./wait-for-photon-billing.ts";

const listSchema = z.looseObject({ projects: z.array(photonProjectSchema) });

/** A Photon slug (3–63 lowercase letters, digits and hyphens) from the bot's name, plus 4 random characters because slugs are unique across Photon. */
function newSlug(projectName: string): string {
  const base = projectName
    .toLowerCase()
    .replaceAll(/[^a-z0-9-]+/g, "-")
    .replaceAll(/^-+|-+$/g, "")
    .slice(0, 58);
  const suffix = Array.from({ length: 4 }, () =>
    "abcdefghijklmnopqrstuvwxyz0123456789".charAt(randomInt(36)),
  ).join("");
  return `${base.length >= 3 ? base : "botstack"}-${suffix}`;
}

function ready(project: PhotonProject, created: boolean) {
  if (
    project.billingInitialization !== undefined &&
    project.billingInitialization !== "completed"
  )
    throw new SetupError({
      step: "channels",
      userMessage:
        "Photon is still setting up this project's billing; run setup again in a minute.",
      why: `Photon made the project ${project.projectId}, and its billing setup hasn't finished.`,
      fix: "Wait a minute.",
      nextCommand: "resume",
    });
  return { id: project.projectId, created };
}

/**
 * The bot's Photon Beta project: the recorded one if Photon still has it, else the one a crash left between create and record (found by the recorded slug), else a new one.
 * Its record is named by the slug.
 */
export async function ensureProject(
  ctx: ChannelContext,
): Promise<{ id: string; created: boolean }> {
  const { dir, projectName } = ctx;
  const token = photonToken(ctx);
  const memo: { organizationId?: Promise<string> } = {};
  const organizationId = () =>
    (memo.organizationId ??= photonOrganizationId({
      token,
      env: ctx.env,
      step: "channels",
      prompt: ctx.yes ? undefined : ctx.prompt,
    }));
  const record = (await loadSetupState(dir, "channels"))?.resources
    .filter((r) => r.kind === "photonProject")
    .at(-1);
  if (record?.status === "created" && record.id !== undefined) {
    const found = await callPhoton({
      token,
      method: "GET",
      path: `/v1/projects/${encodeURIComponent(record.id)}`,
      schema: photonProjectSchema,
      step: "channels",
    }).catch((error: Error) => {
      if (photonErrorCode(error)?.endsWith("NOT_FOUND") === true)
        return undefined;
      throw error;
    });
    if (found !== undefined && (found.deletedAt ?? null) === null)
      return ready(found, false);
    ctx.log.info(
      `The Photon project ${record.id} is gone, so setup is making a new one.`,
    );
  } else if (record !== undefined) {
    const listed = await callPhoton({
      token,
      method: "GET",
      path: `/v1/organizations/${encodeURIComponent(await organizationId())}/projects?pageSize=100&query=${encodeURIComponent(projectName)}`,
      schema: listSchema,
      step: "channels",
    });
    const found = listed.projects.find((p) => p.slug === record.name);
    if (found !== undefined) {
      await recordCreated(
        dir,
        "channels",
        "photonProject",
        record.name,
        found.projectId,
      );
      return ready(found, false);
    }
  }

  const slug = newSlug(projectName);
  const createPath = `/v1/organizations/${encodeURIComponent(await organizationId())}/projects`;
  await recordIntent(dir, "channels", "photonProject", slug);
  const made = await callPhoton({
    token,
    method: "POST",
    path: createPath,
    body: { name: projectName, slug },
    schema: photonProjectSchema,
    step: "channels",
  });
  await recordCreated(dir, "channels", "photonProject", slug, made.projectId);
  ctx.log.info(`Made the Photon project ${made.projectId}.`);
  return ready(await waitForPhotonBilling(token, made), true);
}
