import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const lint = (code: string) =>
  lintFixture(code, "src/app/a/_components/x.tsx", "server-only-boundary");

describe("server-only-boundary", () => {
  it.each([
    'import { db } from "~/server/db";',
    'import { channelModules } from "~/modules/channels";',
    'import { a } from "~/modules/channels/types";\nimport { db } from "~/server/db";',
  ])("flags a client file importing server code: %s", async (imports) => {
    expect(await lint(`"use client";\n${imports}`)).not.toHaveLength(0);
  });
  it("allows type-only imports", async () => {
    const code = `"use client";
import type { Bot } from "~/server/api/routers/bots/create.schema";
import { type Bot as B } from "~/server/api/routers/bots/create.schema";`;
    expect(await lint(code)).toHaveLength(0);
  });
  it("allows a client file to import the values of a .schema file", async () => {
    const code =
      '"use client";\nimport { createBotInput } from "~/server/api/routers/bots/create.schema";';
    expect(await lint(code)).toHaveLength(0);
  });
  it("still flags importing the procedure next to its schema", async () => {
    const code =
      '"use client";\nimport { create } from "~/server/api/routers/bots/create";';
    expect(await lint(code)).not.toHaveLength(0);
  });
  it("ignores files without the directive", async () => {
    const code = 'import { db } from "~/server/db";';
    expect(await lint(code)).toHaveLength(0);
  });
  it("allows a client file to import client code", async () => {
    const code =
      '"use client";\nimport { api } from "~/trpc/react";\nimport { authClient } from "~/server/better-auth/client";';
    expect(await lint(code)).toHaveLength(0);
  });
});
