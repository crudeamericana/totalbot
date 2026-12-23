import { vi } from "vitest";
import { publicAnswersFixture } from "../../../answers/_utils/public-answers.fixture.ts";
import { yesPrompt } from "../../../answers/yes-prompt.ts";
import { saveAnswers } from "../../../state/setup-state.ts";
import { fakeLog, json, tempDir } from "../../github/github-test-helpers.ts";
import type { ChannelContext } from "../channel-setup.ts";

const productionUrl = "https://my-bot.vercel.app";
export const hookUrl = `${productionUrl}/api/composio/triggers`;
export const apiKey = "test-composio-key";
const composioApi = "https://backend.composio.dev";

export type ComposioWorld = {
  authConfigs: { id: string; name: string }[];
  subscriptions: {
    id: string;
    webhook_url: string;
    enabled_events: string[];
    secret: string | null;
  }[];
  /** Answer every `/api/v3/` call 404, as if only `/api/v3.1/` existed. */
  onlyV31?: boolean;
  /** Answer every call with this status. */
  refuse?: number;
  /** Counts what each create made, so ids and test values stay distinct. */
  made: number;
};

export type ComposioCall = {
  method: string;
  path: string;
  apiKey: string | undefined;
  body: Record<string, object | string> | undefined;
};

export const freshWorld = (
  over: Partial<ComposioWorld> = {},
): ComposioWorld => ({ authConfigs: [], subscriptions: [], made: 0, ...over });

/** One Composio REST call answered from `world`, changing it the way Composio would. */
function answerComposio(world: ComposioWorld, call: ComposioCall): Response {
  if (world.refuse !== undefined)
    return json({ error: "refused" }, { status: world.refuse });
  const prefix = world.onlyV31 === true ? "/api/v3.1/" : "/api/v3/";
  if (!call.path.startsWith(prefix)) return json({}, { status: 404 });
  const [path = "", query = ""] = call.path.slice(prefix.length).split("?");
  const next = () => {
    world.made += 1;
    return world.made;
  };
  const words = path.split("/");
  if (path === "auth_configs" && call.method === "GET") {
    const params = new URLSearchParams(query);
    return json({
      items: params.get("toolkit_slug") === "slackbot" ? world.authConfigs : [],
      next_cursor: null,
    });
  }
  if (path === "auth_configs" && call.method === "POST") {
    const config = call.body?.auth_config;
    const name =
      typeof config === "object" && "name" in config ? config.name : "";
    const made = { id: `ac_${next()}`, name: String(name) };
    world.authConfigs.push(made);
    return json(
      {
        toolkit: { slug: "slackbot" },
        auth_config: { id: made.id, is_composio_managed: true },
      },
      { status: 201 },
    );
  }
  if (words[0] === "auth_configs" && call.method === "GET") {
    const found = world.authConfigs.find((c) => c.id === words[1]);
    return found === undefined
      ? json({ error: "not found" }, { status: 404 })
      : json({ ...found, toolkit: { slug: "slackbot" } });
  }
  if (path === "webhook_subscriptions" && call.method === "GET")
    return json({ items: world.subscriptions, next_cursor: null });
  if (path === "webhook_subscriptions" && call.method === "POST") {
    const n = next();
    const made = {
      id: `ws_${n}`,
      webhook_url: String(call.body?.webhook_url),
      enabled_events: ["composio.trigger.message"],
      secret: `test-webhook-secret-${n}`,
    };
    world.subscriptions.push(made);
    return json({ ...made, version: "V3" }, { status: 201 });
  }
  const subscription = world.subscriptions.find((s) => s.id === words[1]);
  if (words[0] === "webhook_subscriptions" && subscription === undefined)
    return json({ error: "not found" }, { status: 404 });
  if (subscription !== undefined && words[2] === "rotate_secret") {
    subscription.secret = `test-webhook-secret-${next()}`;
    return json({ id: subscription.id, secret: subscription.secret });
  }
  if (subscription !== undefined && call.method === "PATCH") {
    if (typeof call.body?.webhook_url === "string")
      subscription.webhook_url = call.body.webhook_url;
    return json({ ...subscription, secret: subscription.secret ?? "unseen" });
  }
  return json({ error: `no fake for ${call.path}` }, { status: 400 });
}

/** Answers a fetch to Composio's API from `world` and records it in `calls`; undefined for any other host. */
export function fakeComposioFetch(world: ComposioWorld, calls: ComposioCall[]) {
  return (url: string, init: RequestInit): Response | undefined => {
    const parsed = new URL(url);
    if (parsed.origin !== composioApi) return undefined;
    const headers = new Headers(init.headers);
    const call: ComposioCall = {
      method: init.method ?? "GET",
      path: `${parsed.pathname}${parsed.search}`,
      apiKey: headers.get("x-api-key") ?? undefined,
      body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    return answerComposio(world, call);
  };
}

/** Stubs `fetch` with a Composio that answers from `world`; each call is recorded. */
function stubComposio(world: ComposioWorld): ComposioCall[] {
  const calls: ComposioCall[] = [];
  const answer = fakeComposioFetch(world, calls);
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init: RequestInit) =>
      Promise.resolve(answer(url, init) ?? new Response("{}", { status: 404 })),
    ),
  );
  return calls;
}

/** A ChannelContext for the Slack setup, with Composio faked from `world` and the Composio key on Vercel unless `existingEnv` says otherwise. */
export async function slackContext(input: {
  world: ComposioWorld;
  existingEnv?: Record<string, string | undefined>;
  env?: Record<string, string>;
  dir?: string;
}) {
  const dir = input.dir ?? tempDir("botstack-slack-");
  if (input.dir === undefined) await saveAnswers(dir, publicAnswersFixture);
  const calls = stubComposio(input.world);
  const logged = fakeLog();
  const context: ChannelContext = {
    dir,
    machine: {
      platform: "darwin",
      env: {},
      isFile: () => false,
      run: () => Promise.reject(new Error("unexpected command")),
    },
    prompt: yesPrompt,
    yes: true,
    env: input.env ?? {},
    projectName: "my-bot",
    vercel: {
      teamId: "team_1",
      teamSlug: "me",
      projectId: "prj_1",
      productionUrl,
    },
    existingEnv: input.existingEnv ?? { COMPOSIO_API_KEY: apiKey },
    existingEnvNames: new Set(),
    log: { path: "/tmp/run.log", secrets: logged.secrets, ...logged.log },
    saveEnv: () => Promise.reject(new Error("unexpected saveEnv")),
  };
  const writes = () => calls.filter((call) => call.method !== "GET");
  return { context, calls, writes, logged, dir };
}
