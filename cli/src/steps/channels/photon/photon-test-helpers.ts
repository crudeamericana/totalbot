import { expect, vi } from "vitest";
import { publicAnswersFixture } from "../../../answers/_utils/public-answers.fixture.ts";
import { scriptedMachine } from "../../../clis/cli-test-helpers.ts";
import { SetupError } from "../../../errors.ts";
import { parseJson } from "../../../http/_utils/parse-json.ts";
import { saveAnswers } from "../../../state/setup-state.ts";
import { fakeLog, tempDir } from "../../github/github-test-helpers.ts";
import type { ChannelContext } from "../channel-setup.ts";
import {
  answerPhoton,
  photonCallBodySchema,
  type PhotonCall,
  type PhotonWorld,
} from "./fake-photon-api.ts";

export { freshWorld, setupLink, signInLink } from "./fake-photon-api.ts";
export type { PhotonWorld } from "./fake-photon-api.ts";

const productionUrl = "https://my-bot.vercel.app";
export const hookUrl = `${productionUrl}/api/channels/photon`;
const photonApi = "https://api.photon.codes";

/** Answers a fetch to Photon's API from `world` and records it in `calls`; undefined for any other host. */
export function fakePhotonFetch(world: PhotonWorld, calls: PhotonCall[]) {
  return (url: string, init: RequestInit): Response | undefined => {
    if (!url.startsWith(photonApi)) return undefined;
    const call: PhotonCall = {
      method: init.method ?? "GET",
      path: url.slice(photonApi.length),
      body: photonCallBodySchema.safeParse(
        parseJson(typeof init.body === "string" ? init.body : ""),
      ).data,
      headers: new Headers(init.headers),
    };
    calls.push(call);
    return answerPhoton(world, call);
  };
}

/**
 * A ChannelContext whose Photon API answers from `world`. `lines()` is each call as `METHOD /path`, bodies left out; `calls` holds them whole.
 * `env` defaults to PHOTON_API_TOKEN set to the world's token; pass `{}` to sign in.
 */
export async function photonContext(input: {
  world: PhotonWorld;
  env?: Record<string, string | undefined>;
  existingEnv?: Record<string, string | undefined>;
  yes?: boolean;
  /** Whether a person is at a terminal. */
  terminal?: boolean;
  /** saveEnv refuses a write that holds this variable. */
  failSaving?: string;
  /** Variables the project has, whether or not their values could be read (a sensitive one can't). */
  existingEnvNames?: string[];
  /** Answers the organization question; default the first option. */
  pickOrganization?: string;
}) {
  const dir = tempDir("botstack-photon-");
  await saveAnswers(dir, publicAnswersFixture);
  const calls: PhotonCall[] = [];
  const answer = fakePhotonFetch(input.world, calls);
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init: RequestInit) =>
      Promise.resolve(answer(url, init) ?? new Response("{}", { status: 404 })),
    ),
  );
  const scripted = scriptedMachine({
    platform: "darwin",
    answer: () => undefined,
  });
  const machine = { ...scripted, isTerminal: input.terminal };
  const logged = fakeLog();
  const saved: Record<string, string>[] = [];
  const asked: string[] = [];
  const opened: string[] = [];
  const context: ChannelContext = {
    dir,
    machine,
    prompt: {
      text: () => Promise.reject(new Error("unexpected text prompt")),
      password: () => Promise.reject(new Error("unexpected password prompt")),
      multiselect: () => Promise.reject(new Error("unexpected multiselect")),
      async select(question) {
        asked.push(question.message);
        const picked =
          question.options.find((o) => o.value === input.pickOrganization) ??
          question.options[0];
        if (picked === undefined) return expect.unreachable("no options");
        return picked.value;
      },
    },
    yes: input.yes ?? false,
    env: input.env ?? { PHOTON_API_TOKEN: input.world.token },
    projectName: "my-bot",
    vercel: {
      teamId: "team_1",
      teamSlug: "me",
      projectId: "prj_1",
      productionUrl,
    },
    existingEnv: input.existingEnv ?? {},
    existingEnvNames: new Set(input.existingEnvNames),
    log: { path: "/tmp/run.log", secrets: logged.secrets, ...logged.log },
    saveEnv: async (env) => {
      if (input.failSaving !== undefined && input.failSaving in env)
        throw new SetupError({
          step: "channels",
          userMessage: "Vercel is down",
          why: "A test refuses the write.",
          fix: "Try again.",
        });
      saved.push(env);
    },
    open: (url) => opened.push(url),
  };
  const lines = () => calls.map((c) => `${c.method} ${c.path}`);
  return { context, calls, lines, logged, saved, asked, opened, dir };
}
