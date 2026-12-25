import { expect, it } from "vitest";
import { supportsLocalRoutineScheduler } from "./local-scheduler-policy";

it("only starts the scheduler for explicit local mode with two loopback stores, never hosted or remote", () => {
  const local = {
    ZIPBOT_LOCAL_WEB_ONLY: "1",
    DATABASE_URL: "postgresql://zipbot@127.0.0.1/zipbot",
    REDIS_URL: "redis://127.0.0.1:6379",
  };
  expect(supportsLocalRoutineScheduler(local)).toBe(true);
  expect(supportsLocalRoutineScheduler({ ...local, VERCEL: "1" })).toBe(false);
  expect(
    supportsLocalRoutineScheduler({
      ...local,
      ZIPBOT_LOCAL_WEB_ONLY: undefined,
    }),
  ).toBe(false);
  expect(
    supportsLocalRoutineScheduler({
      ...local,
      DATABASE_URL: "postgresql://example.com/zipbot",
    }),
  ).toBe(false);
  expect(
    supportsLocalRoutineScheduler({
      ...local,
      REDIS_URL: "redis://127.0.0.1@example.com",
    }),
  ).toBe(false);
  expect(
    supportsLocalRoutineScheduler({ ...local, REDIS_URL: undefined }),
  ).toBe(false);
});
