import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const code = "export const x = process.env.X;";
const lint = (snippet: string, path = "src/app/x.ts") =>
  lintFixture(snippet, path, "no-process-env");

describe("no-process-env", () => {
  it("flags process.env in app code", async () => {
    expect(await lint(code)).toHaveLength(1);
  });
  it.each([
    "src/env.js",
    "src/modules/channels/slack/env.ts",
    "next.config.js",
    "prisma.config.ts",
    "playwright.config.ts",
    "vitest.config.ts",
  ])("allows process.env in %s", async (path) => {
    expect(await lint(code, path)).toHaveLength(0);
  });
  it.each([
    "src/modules/channels/slack/channel.ts",
    "src/modules/channels/env.ts",
    "src/modules/channels/slack/_utils/env.ts",
    "src/env.ts",
    "src/server/env.ts",
    "src/server/env.js",
    "prettier.config.js",
    "knip.config.ts",
  ])("flags process.env in %s", async (path) => {
    expect(await lint(code, path)).toHaveLength(1);
  });
  it.each([
    "export const { env } = process;",
    'export const x = process["env"].X;',
    "export const x = process?.env.X;",
    "let env; ({ env } = process);",
    'export const x = require("process").env.X;',
    'export const { env } = require("node:process");',
    'const nodeProcess = require("process"); export const x = nodeProcess.env.X;',
    'export const x = (await import("process")).env.X;',
    'export const { env } = await import("node:process");',
    'import { env } from "node:process"; export const x = env.X;',
    'import { env as inherited } from "process"; export const x = inherited.X;',
    'import * as nodeProcess from "node:process"; export const x = nodeProcess.env.X;',
    'import process from "node:process"; export const x = process.env.X;',
    'import runtime from "node:process"; export const x = runtime.env.X;',
    "export const f = () => process.env.X;",
    'export { env } from "node:process";',
    'export { env as processEnv } from "process";',
    'export * from "node:process";',
  ])("flags `%s`", async (snippet) => {
    expect(await lint(snippet)).toHaveLength(1);
  });
  it.each([
    "const env = {}; export const x = [process.argv, process[env], env];",
    'import { argv } from "node:process"; import * as nodeProcess from "node:process"; export const x = [argv, nodeProcess.cwd()];',
    "const process = { env: { X: 1 } }; export const x = process.env.X;",
    "export const read = (process: { env: { X: string } }) => process.env.X;",
    "export function read(process: { env: object }) { const { env } = process; return env; }",
    'export const x = require("./process").env;',
    'export { argv } from "node:process";',
    'export { env } from "./settings";',
  ])("allows `%s`", async (snippet) => {
    expect(await lint(snippet)).toHaveLength(0);
  });
});
