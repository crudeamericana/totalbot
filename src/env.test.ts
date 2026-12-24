import { describe, expect, it } from "vitest";

import { createBotstackEnv } from "~/env";

const requiredEnv = {
  DATABASE_URL: "postgres://user:password@localhost:5432/botstack",
  REDIS_URL: "redis://localhost:6379",
  BETTER_AUTH_SECRET: "a-secret-of-at-least-32-characters-long",
  BETTER_AUTH_URL: "http://localhost:3000",
  COMPOSIO_API_KEY: "composio-key",
  AI_GATEWAY_API_KEY: "gateway-key",
};

describe("createBotstackEnv", () => {
  it("allows plain chat without Composio and accepts explicit local web-only mode", () => {
    const { COMPOSIO_API_KEY: _key, ...withoutComposio } = requiredEnv;
    const env = createBotstackEnv({
      ...withoutComposio,
      ZIPBOT_LOCAL_WEB_ONLY: "1",
    });
    expect(env.COMPOSIO_API_KEY).toBeUndefined();
    expect(env.ZIPBOT_LOCAL_WEB_ONLY).toBe("1");
  });

  it("rejects a model id without a provider prefix", () => {
    expect(() =>
      createBotstackEnv({
        ...requiredEnv,
        BOTSTACK_DEFAULT_MODEL: "claude-opus",
      }),
    ).toThrowError(/BOTSTACK_DEFAULT_MODEL.*openai\/gpt-5-mini/s);
  });

  it("rejects a database url that is not Postgres", () => {
    expect(() =>
      createBotstackEnv({
        ...requiredEnv,
        DATABASE_URL: "mysql://localhost/db",
      }),
    ).toThrowError(/DATABASE_URL must be a Postgres URL/);
  });

  it("rejects an https Redis URL, which is Upstash's REST endpoint", () => {
    expect(() =>
      createBotstackEnv({
        ...requiredEnv,
        REDIS_URL: "https://example.upstash.io",
      }),
    ).toThrowError(/REDIS_URL must be a redis:\/\/ or rediss:\/\/ URL/);
  });

  it("accepts a rediss URL", () => {
    expect(
      createBotstackEnv({
        ...requiredEnv,
        REDIS_URL: "rediss://default:pw@host:6379",
      }).REDIS_URL,
    ).toBe("rediss://default:pw@host:6379");
  });

  it("defaults the model", () => {
    expect(createBotstackEnv(requiredEnv).BOTSTACK_DEFAULT_MODEL).toBe(
      "openai/gpt-5-mini",
    );
  });
});

describe("createBotstackEnv in the browser", () => {
  it("loads without the server variables, which the browser never has", () => {
    expect(
      createBotstackEnv({ NODE_ENV: "production" }, { isServer: false })
        .NODE_ENV,
    ).toBe("production");
  });
});

describe("createBotstackEnv for the tRPC client's base URL", () => {
  it("defaults the port to 3000", () => {
    expect(createBotstackEnv(requiredEnv).PORT).toBe(3000);
  });

  it("rejects a port that is not a number", () => {
    expect(() =>
      createBotstackEnv({ ...requiredEnv, PORT: "http" }),
    ).toThrowError(/PORT must be a port number/);
  });

  it("rejects a VERCEL_URL with a scheme", () => {
    expect(() =>
      createBotstackEnv({ ...requiredEnv, VERCEL_URL: "https://x.vercel.app" }),
    ).toThrowError(/VERCEL_URL must be a bare host name/);
  });
});

describe("createBotstackEnv during next build", () => {
  it("refuses SKIP_ENV_VALIDATION, so a deploy never skips validation", () => {
    expect(() =>
      createBotstackEnv(
        {},
        { skipValidation: true, nextPhase: "phase-production-build" },
      ),
    ).toThrowError(/SKIP_ENV_VALIDATION is set during next build\. Unset it/);
  });

  it("allows SKIP_ENV_VALIDATION outside a production build", () => {
    expect(() => createBotstackEnv({}, { skipValidation: true })).not.toThrow();
  });

  it("validates normally during a production build", () => {
    expect(
      createBotstackEnv(requiredEnv, { nextPhase: "phase-production-build" })
        .DATABASE_URL,
    ).toBe(requiredEnv.DATABASE_URL);
  });

  it("accepts the Vercel OIDC token in place of the AI Gateway key", () => {
    const { AI_GATEWAY_API_KEY: _key, ...withoutKey } = requiredEnv;
    expect(
      createBotstackEnv({ ...withoutKey, VERCEL_OIDC_TOKEN: "x" })
        .AI_GATEWAY_API_KEY,
    ).toBeUndefined();
  });

  it("accepts a Vercel deployment, whose functions get the OIDC token per request", () => {
    const { AI_GATEWAY_API_KEY: _key, ...withoutKey } = requiredEnv;
    expect(
      createBotstackEnv({ ...withoutKey, VERCEL: "1" }).AI_GATEWAY_API_KEY,
    ).toBeUndefined();
  });

  it("allows the explicit card-free setup to boot without a Gateway key", () => {
    const { AI_GATEWAY_API_KEY: _key, ...withoutKey } = requiredEnv;
    expect(
      createBotstackEnv({ ...withoutKey, ZIPBOT_MODEL_MODE: "openrouter_free" })
        .ZIPBOT_MODEL_MODE,
    ).toBe("openrouter_free");
  });
  it("requires the AI Gateway key when there is no OIDC token", () => {
    const { AI_GATEWAY_API_KEY: _key, ...withoutKey } = requiredEnv;
    expect(() => createBotstackEnv(withoutKey)).toThrowError(
      /AI_GATEWAY_API_KEY is required, for example the key from your Vercel AI Gateway/,
    );
  });
});

describe("local inference environment", () => {
  const { AI_GATEWAY_API_KEY: _unused, ...base } = requiredEnv;
  const local = {
    ...base,
    ZIPBOT_MODEL_MODE: "ollama_local",
    ZIPBOT_LOCAL_WEB_ONLY: "1",
    ZIPBOT_LOCAL_MODEL: "qwen3:4b-q4_K_M",
  };
  it("requires no model key but requires the reviewed model and loopback-only installation", () => {
    expect(createBotstackEnv(local).AI_GATEWAY_API_KEY).toBeUndefined();
    for (const patch of [
      { VERCEL: "1" },
      { ZIPBOT_LOCAL_WEB_ONLY: undefined },
      { BETTER_AUTH_URL: "https://zip.example" },
      { DATABASE_URL: "postgres://remote.example/db" },
      { DATABASE_URL: "postgres://localhost/db?host=remote.example" },
      { DATABASE_URL: "postgres://localhost/db?%68ost=remote.example" },
      { REDIS_URL: "redis://localhost:6379?host=remote.example" },
      { REDIS_URL: "redis://localhost:6379#fragment" },
      { REDIS_URL: "redis://remote.example:6379" },
      { ZIPBOT_LOCAL_MODEL: "qwen3:cloud" },
      { ZIPBOT_LOCAL_MODEL: undefined },
    ])
      expect(() => createBotstackEnv({ ...local, ...patch })).toThrow();
  });
});
