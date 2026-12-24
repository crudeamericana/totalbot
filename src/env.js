import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";
import localModels from "./shared/local-models.json" with { type: "json" };

const defaultModel = "openai/gpt-5-mini";
const gatewayKeyMessage =
  "AI_GATEWAY_API_KEY is required, for example the key from your Vercel AI Gateway";

const serverSchema = {
  DATABASE_URL: z.url({
    protocol: /^postgres(ql)?$/,
    error:
      "DATABASE_URL must be a Postgres URL, for example postgres://user:password@localhost:5432/botstack",
  }),
  REDIS_URL: z.url({
    protocol: /^rediss?$/,
    error:
      "REDIS_URL must be a redis:// or rediss:// URL (Upstash: use the TCP URL, not the REST https:// URL), for example rediss://default:password@host:6379",
  }),
  BETTER_AUTH_SECRET: z
    .string({
      error:
        "BETTER_AUTH_SECRET is required, for example the output of `openssl rand -base64 32`",
    })
    .min(32, {
      error:
        "BETTER_AUTH_SECRET must be at least 32 characters, for example the output of `openssl rand -base64 32`",
    }),
  BETTER_AUTH_URL: z.url({
    error:
      "BETTER_AUTH_URL must be the app's public URL, for example http://localhost:3000",
  }),
  // Plain chat and file jobs do not use Composio. A configured connection is explicitly optional.
  COMPOSIO_API_KEY: z.string().min(1).optional(),
  ZIPBOT_MODEL_MODE: z
    .enum(["openrouter_free", "gateway", "ollama_local"])
    .optional(),
  ZIPBOT_LOCAL_MODEL: z
    .string()
    .refine((id) => localModels.some((m) => m.id === id), {
      error:
        "Choose a reviewed ZipBot local model via python setup.py --local-models",
    })
    .optional(),
  ZIPBOT_SIGNUP_CODE: z
    .string()
    .regex(/^[A-Za-z0-9_-]{32,128}$/, {
      error:
        "ZIPBOT_SIGNUP_CODE must be a private random URL-safe code of 32-128 characters",
    })
    .optional(),
  ZIPBOT_LOCAL_WEB_ONLY: z.enum(["1"]).optional(),
  // Required unless on Vercel or VERCEL_OIDC_TOKEN is set, checked in createFinalSchema.
  AI_GATEWAY_API_KEY: z
    .string()
    .min(1, { error: gatewayKeyMessage })
    .optional(),
  VERCEL_OIDC_TOKEN: z.string().min(1).optional(),
  // Vercel sets VERCEL=1 at build and run time; functions get the OIDC token per request, not in process.env.
  VERCEL: z.string().optional(),
  BOTSTACK_DEFAULT_MODEL: z
    .string()
    .regex(/^[a-z0-9-]+\/[a-z0-9.-]+$/, {
      error: `BOTSTACK_DEFAULT_MODEL must be a provider-prefixed model id, for example ${defaultModel}`,
    })
    .default(defaultModel),
  VERCEL_URL: z
    .string()
    .regex(/^[^/:]+$/, {
      error:
        "VERCEL_URL must be a bare host name, as Vercel sets it, for example botstack.vercel.app",
    })
    .optional(),
  PHOTON_PROJECT_ID: z.string().min(1).optional(),
  PHOTON_API_KEY: z.string().min(1).optional(),
  PHOTON_WEBHOOK_SECRET: z.string().min(1).optional(),
  COMPOSIO_WEBHOOK_SECRET: z.string().min(1).optional(),
  PORT: z.coerce
    .number({ error: "PORT must be a port number, for example 3000" })
    .int({ error: "PORT must be a port number, for example 3000" })
    .default(3000),
};

// Read in the browser too: the tRPC client logs every call in development.
const sharedSchema = {
  NODE_ENV: z
    .enum(["development", "test", "production"], {
      error: "NODE_ENV must be development, test or production",
    })
    .default("development"),
};

/** @typedef {{ [Key in keyof typeof serverSchema | keyof typeof sharedSchema]?: string | undefined }} RuntimeEnv */

/**
 * @param {RuntimeEnv} runtimeEnv
 * @param {{ skipValidation?: boolean, nextPhase?: string, isServer?: boolean }} [options]
 */
export function createBotstackEnv(runtimeEnv, options = {}) {
  const { skipValidation = false, nextPhase, isServer } = options;
  // CI may skip validation for lint and tests, but a build that skips it would deploy unchecked.
  if (skipValidation && nextPhase === "phase-production-build") {
    throw new Error(
      "SKIP_ENV_VALIDATION is set during next build. Unset it, so a deployed app never runs without validated environment variables.",
    );
  }
  return createEnv({
    server: serverSchema,
    shared: sharedSchema,
    client: {},
    runtimeEnv: {
      DATABASE_URL: runtimeEnv.DATABASE_URL,
      REDIS_URL: runtimeEnv.REDIS_URL,
      BETTER_AUTH_SECRET: runtimeEnv.BETTER_AUTH_SECRET,
      BETTER_AUTH_URL: runtimeEnv.BETTER_AUTH_URL,
      COMPOSIO_API_KEY: runtimeEnv.COMPOSIO_API_KEY,
      ZIPBOT_MODEL_MODE: runtimeEnv.ZIPBOT_MODEL_MODE,
      ZIPBOT_LOCAL_MODEL: runtimeEnv.ZIPBOT_LOCAL_MODEL,
      ZIPBOT_SIGNUP_CODE: runtimeEnv.ZIPBOT_SIGNUP_CODE,
      ZIPBOT_LOCAL_WEB_ONLY: runtimeEnv.ZIPBOT_LOCAL_WEB_ONLY,
      AI_GATEWAY_API_KEY: runtimeEnv.AI_GATEWAY_API_KEY,
      VERCEL_OIDC_TOKEN: runtimeEnv.VERCEL_OIDC_TOKEN,
      VERCEL: runtimeEnv.VERCEL,
      BOTSTACK_DEFAULT_MODEL: runtimeEnv.BOTSTACK_DEFAULT_MODEL,
      VERCEL_URL: runtimeEnv.VERCEL_URL,
      PHOTON_PROJECT_ID: runtimeEnv.PHOTON_PROJECT_ID,
      PHOTON_API_KEY: runtimeEnv.PHOTON_API_KEY,
      PHOTON_WEBHOOK_SECRET: runtimeEnv.PHOTON_WEBHOOK_SECRET,
      COMPOSIO_WEBHOOK_SECRET: runtimeEnv.COMPOSIO_WEBHOOK_SECRET,
      PORT: runtimeEnv.PORT,
      NODE_ENV: runtimeEnv.NODE_ENV,
    },
    skipValidation,
    isServer,
    // In the browser `shape` holds only shared variables, so the gateway check would always fail there.
    createFinalSchema: (shape) =>
      z
        .object(shape)
        .refine(
          (values) =>
            !("AI_GATEWAY_API_KEY" in shape) ||
            values.ZIPBOT_MODEL_MODE === "openrouter_free" ||
            values.ZIPBOT_MODEL_MODE === "ollama_local" ||
            Boolean(values.AI_GATEWAY_API_KEY) ||
            Boolean(values.VERCEL_OIDC_TOKEN) ||
            values.VERCEL === "1",
          { error: gatewayKeyMessage, path: ["AI_GATEWAY_API_KEY"] },
        )
        .refine(
          (values) =>
            !("ZIPBOT_MODEL_MODE" in shape) ||
            values.ZIPBOT_MODEL_MODE !== "ollama_local" ||
            (values.ZIPBOT_LOCAL_WEB_ONLY === "1" &&
              !values.VERCEL &&
              !values.VERCEL_OIDC_TOKEN &&
              values.BETTER_AUTH_URL === "http://localhost:3000" &&
              !!values.ZIPBOT_LOCAL_MODEL &&
              [values.DATABASE_URL, values.REDIS_URL].every((u) => {
                try {
                  return ["localhost", "127.0.0.1", "[::1]"].includes(
                    new URL(String(u)).hostname,
                  );
                } catch {
                  return false;
                }
              })),
          {
            error:
              "On-device AI requires a loopback-only local ZipBot installation and reviewed model",
            path: ["ZIPBOT_MODEL_MODE"],
          },
        ),
    emptyStringAsUndefined: true,
    onValidationError: (issues) => {
      const problems = issues.map((issue) => issue.message).join("\n");
      throw new Error(`Invalid environment variables:\n${problems}`);
    },
  });
}

// Next inlines only literal process.env.X reads, so the keys are spelled out.
export const env = createBotstackEnv(
  {
    DATABASE_URL: process.env.DATABASE_URL,
    REDIS_URL: process.env.REDIS_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    COMPOSIO_API_KEY: process.env.COMPOSIO_API_KEY,
    ZIPBOT_MODEL_MODE: process.env.ZIPBOT_MODEL_MODE,
    ZIPBOT_LOCAL_MODEL: process.env.ZIPBOT_LOCAL_MODEL,
    ZIPBOT_SIGNUP_CODE: process.env.ZIPBOT_SIGNUP_CODE,
    ZIPBOT_LOCAL_WEB_ONLY: process.env.ZIPBOT_LOCAL_WEB_ONLY,
    AI_GATEWAY_API_KEY: process.env.AI_GATEWAY_API_KEY,
    VERCEL_OIDC_TOKEN: process.env.VERCEL_OIDC_TOKEN,
    VERCEL: process.env.VERCEL,
    BOTSTACK_DEFAULT_MODEL: process.env.BOTSTACK_DEFAULT_MODEL,
    VERCEL_URL: process.env.VERCEL_URL,
    PHOTON_PROJECT_ID: process.env.PHOTON_PROJECT_ID,
    PHOTON_API_KEY: process.env.PHOTON_API_KEY,
    PHOTON_WEBHOOK_SECRET: process.env.PHOTON_WEBHOOK_SECRET,
    COMPOSIO_WEBHOOK_SECRET: process.env.COMPOSIO_WEBHOOK_SECRET,
    PORT: process.env.PORT,
    NODE_ENV: process.env.NODE_ENV,
  },
  {
    skipValidation: Boolean(process.env.SKIP_ENV_VALIDATION),
    nextPhase: process.env.NEXT_PHASE,
  },
);
