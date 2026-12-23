import { z } from "zod";
import { json } from "../../github/github-test-helpers.ts";

export const setupLink = "https://t.me/example_setup_bot?start=setup1";
export const signInLink = "https://app.photon.codes/device?code=ABCD-EFGH";

export type PhotonWorld = {
  /** The bearer token Photon accepts; the device sign-in hands out this one. */
  token: string;
  organizations: { organizationId: string; name: string }[];
  projects: {
    projectId: string;
    name: string;
    slug: string;
    billingInitialization?: string;
  }[];
  /** What a new project's billing says when it is created. Default "completed". */
  newBilling?: string;
  /** A key made in Photon's dashboard may have no name. */
  apiKeys: { apiKeyId: string; name?: string; projectId: string }[];
  webhooks: { id: string; name: string; url: string; projectId: string }[];
  telegramBot?: { id: string; username: string };
  /** A Telegram bot setup in progress, and how many more reads see it running. */
  telegramSetup?: { operationId: string; runningReads: number };
  /** Whether the person finishes the bot in Telegram while setup waits. */
  telegramFinishes?: boolean;
  /** The OAuth error each poll of the device token answers, in order, before the grant. */
  deviceAnswers: string[];
  /** Seconds the device and refresh grants last. */
  grantSeconds: number;
  /** Counts what each create made, so ids and test values stay distinct. */
  made: number;
};

export const freshWorld = (over: Partial<PhotonWorld> = {}): PhotonWorld => ({
  token: "test-photon-token",
  organizations: [{ organizationId: "pho_org_1", name: "Me" }],
  projects: [],
  apiKeys: [],
  webhooks: [],
  deviceAnswers: [],
  grantSeconds: 3600,
  made: 0,
  ...over,
});

/** The request body fields the fake reads. */
export const photonCallBodySchema = z.looseObject({
  name: z.string().optional(),
  slug: z.string().optional(),
  url: z.string().optional(),
  permissions: z.array(z.string()).optional(),
  grant_type: z.string().optional(),
});

export type PhotonCall = {
  method: string;
  /** Path and query, as sent. */
  path: string;
  body: z.infer<typeof photonCallBodySchema> | undefined;
  headers: Headers;
};

const problem = (status: number, code: string, detail: string, more = {}) =>
  json(
    { type: "about:blank", title: "Refused", status, code, detail, ...more },
    { status },
  );

/** Device sign-in and token refresh, which need no bearer token. */
function answerAuth(world: PhotonWorld, call: PhotonCall): Response {
  if (call.path === "/v1/auth/device/code")
    return json({
      device_code: "test-device-code",
      expires_in: 600,
      interval: 5,
      user_code: "ABCD-EFGH",
      verification_uri: "https://app.photon.codes/device",
      verification_uri_complete: signInLink,
    });
  const refused =
    call.body?.grant_type === "refresh_token"
      ? undefined
      : world.deviceAnswers.shift();
  if (refused !== undefined) return json({ error: refused }, { status: 400 });
  return json({
    access_token: world.token,
    expires_in: world.grantSeconds,
    refresh_token: `test-refresh-token-${world.made}`,
    user: { email: "me@example.com", id: "pho_acc_1" },
  });
}

/** The Telegram bot as a platform resource, and the setup operation that makes it. */
function answerTelegram(
  world: PhotonWorld,
  call: PhotonCall,
  projectId: string,
  rest: string,
): Response {
  const bot = (b: { id: string; username: string }) => ({
    id: b.id,
    projectId,
    type: "telegram_bot",
    state: "active",
    abilities: ["telegram"],
    detail: {
      displayName: "My Bot",
      username: b.username,
      url: `https://t.me/${b.username}`,
    },
  });
  const operation = (operationId: string, state: string) => ({
    operationId,
    projectId,
    resourceType: "telegram_bot",
    type: "resource.provision",
    state,
    ...(state === "running" ? { detail: { setupUrl: setupLink } } : {}),
  });
  if (rest.startsWith("resources"))
    return json({
      resources:
        world.telegramBot === undefined ? [] : [bot(world.telegramBot)],
    });
  if (rest === "telegram/bots" && call.method === "POST") {
    if (world.telegramSetup !== undefined)
      return problem(
        409,
        "TELEGRAM_PROVISION_IN_PROGRESS",
        "A setup is running.",
        {
          operationId: world.telegramSetup.operationId,
        },
      );
    world.made += 1;
    world.telegramSetup = {
      operationId: `pho_op_${world.made}`,
      runningReads: 0,
    };
    return json(operation(world.telegramSetup.operationId, "running"), {
      status: 202,
    });
  }
  const setup = world.telegramSetup;
  if (setup === undefined || rest !== `operations/${setup.operationId}`)
    return problem(404, "OPERATION_NOT_FOUND", "No such operation.");
  if (world.telegramFinishes !== true || setup.runningReads > 0) {
    setup.runningReads -= 1;
    return json({ operation: operation(setup.operationId, "running") });
  }
  world.telegramBot = { id: "pho_res_1", username: "my_bot" };
  world.telegramSetup = undefined;
  return json({
    operation: operation(setup.operationId, "succeeded"),
    resource: bot(world.telegramBot),
  });
}

/** One Photon API call answered from `world`, changing it the way Photon would. */
export function answerPhoton(world: PhotonWorld, call: PhotonCall): Response {
  if (call.path.startsWith("/v1/auth/")) return answerAuth(world, call);
  if (call.headers.get("Authorization") !== `Bearer ${world.token}`)
    return problem(401, "UNAUTHENTICATED", "Sign in.");
  const url = new URL(call.path, "https://api.photon.codes");
  const next = () => {
    world.made += 1;
    return world.made;
  };
  if (url.pathname === "/v1/organizations")
    return json({
      organizations: world.organizations,
      ownedOrganizationIds: [],
    });
  const inOrganization = /^\/v1\/organizations\/[^/]+\/projects$/.exec(
    url.pathname,
  );
  if (inOrganization !== null && call.method === "GET")
    return json({
      projects: world.projects.filter((p) =>
        p.name.includes(url.searchParams.get("query") ?? ""),
      ),
    });
  if (inOrganization !== null) {
    const project = {
      projectId: `pho_prj_${next()}`,
      name: call.body?.name ?? "",
      slug: call.body?.slug ?? "",
      billingInitialization: world.newBilling ?? "completed",
    };
    world.projects.push(project);
    return json(project, { status: 201 });
  }
  const [, projectId = "", rest = ""] =
    /^\/v1\/projects\/([^/]+)\/?(.*)$/.exec(url.pathname) ?? [];
  if (rest === "") {
    const found = world.projects.find((p) => p.projectId === projectId);
    return found === undefined
      ? problem(404, "RESOURCE_NOT_FOUND", "No such project.")
      : json(found);
  }
  if (rest === "api-keys" && call.method === "GET")
    return json({
      apiKeys: world.apiKeys.filter((k) => k.projectId === projectId),
    });
  if (rest === "api-keys") {
    const n = next();
    const key = {
      apiKeyId: `pho_key_${n}`,
      name: call.body?.name ?? "",
      projectId,
    };
    world.apiKeys.push(key);
    return json(
      {
        ...key,
        permissions: call.body?.permissions,
        secret: `test-api-key-${n}`,
      },
      { status: 201 },
    );
  }
  if (rest.startsWith("api-keys/")) {
    world.apiKeys = world.apiKeys.filter(
      (k) => `api-keys/${k.apiKeyId}` !== rest,
    );
    return json({ revokedAt: "now" });
  }
  if (rest === "webhooks/destinations" && call.method === "GET")
    return json({
      destinations: world.webhooks.filter((w) => w.projectId === projectId),
    });
  if (rest === "webhooks/destinations") {
    const n = next();
    const hook = {
      id: `pho_whd_${n}`,
      name: call.body?.name ?? "",
      url: call.body?.url ?? "",
      projectId,
    };
    world.webhooks.push(hook);
    return json(
      { ...hook, status: "enabled", signingSecret: `test-signing-secret-${n}` },
      { status: 201 },
    );
  }
  const hook = world.webhooks.find(
    (w) => rest === `webhooks/destinations/${w.id}`,
  );
  if (rest.startsWith("webhooks/") && hook === undefined)
    return problem(
      404,
      "WEBHOOK_DESTINATION_NOT_FOUND",
      "No such destination.",
    );
  if (hook !== undefined && call.method === "DELETE") {
    world.webhooks = world.webhooks.filter((w) => w !== hook);
    return json({ ...hook, deletedAt: "now" });
  }
  if (hook !== undefined) {
    hook.url = call.body?.url ?? hook.url;
    return json(hook);
  }
  if (rest.startsWith("platforms/"))
    return answerTelegram(
      world,
      call,
      projectId,
      rest.slice("platforms/".length),
    );
  return problem(404, "NOT_FOUND", `No fake for ${call.method} ${call.path}`);
}
