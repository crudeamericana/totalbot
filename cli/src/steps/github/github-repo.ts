import { z } from "zod";
import { SetupError } from "../../errors.ts";
import { HttpStatusError } from "../../http/errors.ts";
import { request } from "../../http/request.ts";
import {
  loadSetupState,
  recordCreated,
  recordIntent,
} from "../../state/setup-state.ts";

const oneHourMs = 60 * 60 * 1000;

const repoSchema = z.object({
  id: z.number(),
  full_name: z.string(),
  clone_url: z.string(),
  private: z.boolean(),
  created_at: z.string(),
  owner: z.object({ login: z.string(), type: z.string() }),
});

/** Finds this run's repo by name (reusing it if setup state says it is ours) or creates it private, recording intent before the create and the id after. */
export async function ensureGithubRepo(input: {
  dir: string;
  owner: string | undefined;
  name: string;
}): Promise<{ id: number; fullName: string; cloneUrl: string }> {
  const { dir, name } = input;
  const { login } = await request("github", {
    method: "GET",
    path: "/user",
    schema: z.object({ login: z.string() }),
    step: "github",
  });
  const owner = input.owner ?? login;
  const fullName = `${owner}/${name}`;
  const notOurs = (why: string) =>
    new SetupError({
      step: "github",
      userMessage: `${fullName} already exists on GitHub and Totalbot didn't create it`,
      why,
      fix: "Start a new setup with a different repository name (set BOTSTACK_GITHUB_REPO).",
      nextCommand: "create",
    });

  const state = await loadSetupState(dir, "github");
  const record = state?.resources.find(
    (r) => r.kind === "githubRepo" && r.name === fullName,
  );
  const existing = await request("github", {
    method: "GET",
    path: `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,
    schema: repoSchema,
    step: "github",
  }).catch((error: Error) => {
    if (error instanceof HttpStatusError && error.status === 404)
      return undefined;
    throw error;
  });

  if (existing !== undefined) {
    const sameId =
      record?.status === "created" && record.id === String(existing.id);
    const justCreatedByUs =
      record?.status === "intended" &&
      Date.now() - Date.parse(existing.created_at) < oneHourMs &&
      (existing.owner.type === "Organization" ||
        existing.owner.login.toLowerCase() === login.toLowerCase());
    if (!sameId && !justCreatedByUs)
      throw notOurs(
        record === undefined
          ? "It isn't in this project's setup record, and Totalbot never pushes into a repository it didn't create."
          : "It was not created by this setup in the last hour, or not by your GitHub login, so it may belong to something else.",
      );
    if (!existing.private)
      throw new SetupError({
        step: "github",
        userMessage: `${fullName} is public`,
        why: "The template must go in a private repository, and Totalbot will not push it to a public one.",
        fix: `Make ${fullName} private on GitHub (Settings, Danger Zone, Change visibility).`,
      });
    if (!sameId)
      await recordCreated(
        dir,
        "github",
        "githubRepo",
        fullName,
        String(existing.id),
      );
    return {
      id: existing.id,
      fullName: existing.full_name,
      cloneUrl: existing.clone_url,
    };
  }

  await recordIntent(dir, "github", "githubRepo", fullName);
  const createPath =
    owner.toLowerCase() === login.toLowerCase()
      ? "/user/repos"
      : `/orgs/${encodeURIComponent(owner)}/repos`;
  const created = await request("github", {
    method: "POST",
    path: createPath,
    body: { name, private: true, auto_init: false },
    schema: repoSchema,
    step: "github",
    attempts: 1,
  }).catch((error: Error) => {
    if (error instanceof HttpStatusError && error.status === 422)
      throw notOurs("GitHub reports that the name is already taken.");
    if (
      error instanceof HttpStatusError &&
      error.status === 403 &&
      /secondary rate limit/i.test(error.body)
    )
      throw new SetupError({
        step: "github",
        userMessage:
          "GitHub is limiting how fast your account can create repositories",
        why: "Your account created several repositories recently, so GitHub has blocked new ones for a while.",
        fix: "Wait a few minutes, then run setup again.",
        nextCommand: "resume",
        cause: error,
      });
    if (error instanceof HttpStatusError && error.status === 403)
      throw new SetupError({
        step: "github",
        userMessage: `GitHub would not let your account create ${fullName}`,
        why: "Your GitHub account can't create repositories there, or the organization restricts it.",
        fix: "Sign the GitHub CLI in as a member who can create repositories in that account (`gh auth login`).",
        cause: error,
      });
    throw error;
  });
  await recordCreated(
    dir,
    "github",
    "githubRepo",
    fullName,
    String(created.id),
  );
  return {
    id: created.id,
    fullName: created.full_name,
    cloneUrl: created.clone_url,
  };
}
