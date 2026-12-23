import { describe, expect, it } from "vitest";
import type { SetupState } from "../state/setup-state.ts";
import { publicAnswersFixture } from "./_utils/public-answers.fixture.ts";
import { restoreAnswers } from "./restore-answers.ts";

const databaseUrl = "postgres://me:pw@db.example.com/bot";
const redisUrl = "rediss://default:pw@redis.example.com:6379";

const state = (
  resources: SetupState["resources"] = [],
  answers: Partial<SetupState["answers"]> = {},
): SetupState => ({
  version: 1,
  answers: { ...publicAnswersFixture, ...answers },
  completedSteps: [],
  resources,
});

describe("restoreAnswers", () => {
  it("keeps Marketplace stores when no URL is set", () => {
    expect(restoreAnswers({ state: state(), env: {} })).toMatchObject({
      database: { kind: "marketplace" },
      redis: { kind: "marketplace" },
    });
  });

  it("switches a Marketplace store that was never created to the URL in its env var", () => {
    const restored = restoreAnswers({
      state: state([
        {
          kind: "neonStore",
          name: "my-bot-db",
          status: "intended",
          createdAt: "2026-12-14T00:00:00.000Z",
        },
      ]),
      env: { BOTSTACK_DATABASE_URL: databaseUrl, BOTSTACK_REDIS_URL: redisUrl },
    });
    expect(restored.database).toEqual({ kind: "existing", url: databaseUrl });
    expect(restored.redis).toEqual({ kind: "existing", url: redisUrl });
  });

  it("refuses to switch a store setup already created, naming the env var", () => {
    const error = (() => {
      try {
        return restoreAnswers({
          state: state([
            {
              kind: "upstashStore",
              name: "my-bot-redis",
              id: "store_1",
              status: "created",
              createdAt: "2026-12-14T00:00:00.000Z",
            },
          ]),
          env: { BOTSTACK_REDIS_URL: redisUrl },
        });
      } catch (caught) {
        return caught;
      }
    })();
    expect(error).toMatchObject({
      _tag: "SetupError",
      userMessage: expect.stringContaining("my-bot-redis"),
      fix: expect.stringContaining("BOTSTACK_REDIS_URL"),
    });
  });

  it("still needs the URL of a store the user brought", () => {
    expect(() =>
      restoreAnswers({
        state: state([], { database: { kind: "existing" } }),
        env: {},
      }),
    ).toThrow("The database URL is needed to resume");
  });
});
