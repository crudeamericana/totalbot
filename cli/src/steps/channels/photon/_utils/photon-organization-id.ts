import { z } from "zod";
import type { Env } from "../../../../answers/_utils/raw-answers.ts";
import type { PromptFn } from "../../../../answers/prompt-fn.ts";
import { SetupError, type SetupStep } from "../../../../errors.ts";
import { callPhoton, type PhotonToken } from "./call-photon.ts";

const listSchema = z.looseObject({
  organizations: z.array(
    z.looseObject({ organizationId: z.string(), name: z.string() }),
  ),
});

/**
 * The Photon organization the bot's project lives in, chosen as Photon's CLI chooses it: PHOTON_ORGANIZATION_ID, else the account's only organization.
 * With several, a person picks one; without a prompt (`--yes`) setup stops and names the variable.
 */
export async function photonOrganizationId(input: {
  token: PhotonToken;
  env: Env;
  step: SetupStep;
  prompt: PromptFn | undefined;
}): Promise<string> {
  const fromEnv = input.env.PHOTON_ORGANIZATION_ID?.trim() ?? "";
  if (fromEnv !== "") return fromEnv;
  const { organizations } = await callPhoton({
    token: input.token,
    method: "GET",
    path: "/v1/organizations?pageSize=100",
    schema: listSchema,
    step: input.step,
  });
  const [only] = organizations;
  if (only !== undefined && organizations.length === 1)
    return only.organizationId;
  if (only === undefined)
    throw new SetupError({
      step: input.step,
      userMessage: "Your Photon account has no organization",
      why: "Photon keeps projects in an organization, and this account belongs to none.",
      fix: "Make an organization in the Photon dashboard.",
      nextCommand: "resume",
    });
  if (input.prompt === undefined)
    throw new SetupError({
      step: input.step,
      userMessage: "Setup can't tell which Photon organization to use",
      why: `Your Photon account belongs to ${organizations.length} organizations, and setup is running without questions.`,
      fix: "Set PHOTON_ORGANIZATION_ID to the id of the organization for the bot's project.",
      nextCommand: "resume",
    });
  return input.prompt.select({
    message: "Which Photon organization should the bot's project go in?",
    options: organizations.map((organization) => ({
      value: organization.organizationId,
      label: organization.name,
    })),
  });
}
