import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { check, format, resolveConfig } from "prettier";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { NotImplementedModuleError } from "~/modules/errors";
import { fillRegistryTemplate } from "~/modules/fill-registry-template";
import { memoryPreset } from "~/modules/memory-presets";
import { moduleKinds, moduleManifestSchema } from "~/modules/module-manifest";
import { toTRPCError } from "~/server/errors";

const modulesRoot = import.meta.dirname;
// Lists what is on disk, so the test also holds in a pruned app.
const moduleIdsOf = (kind: (typeof moduleKinds)[number]) =>
  existsSync(join(modulesRoot, kind))
    ? readdirSync(join(modulesRoot, kind), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
    : [];

const allModules = moduleKinds.flatMap((kind) =>
  moduleIdsOf(kind).map((id) => ({ kind, id })),
);

const validManifest = { id: "x", kind: "channels", packages: [], env: [] };

describe("module manifests", () => {
  it("every module folder has a module.json", () => {
    const missing = allModules.filter(
      ({ kind, id }) => !existsSync(join(modulesRoot, kind, id, "module.json")),
    );
    expect(missing).toEqual([]);
  });

  it("every module.json parses and matches its folder", () => {
    for (const { kind, id } of allModules) {
      const manifest = moduleManifestSchema.parse(
        JSON.parse(
          readFileSync(join(modulesRoot, kind, id, "module.json"), "utf8"),
        ),
      );
      expect({ kind: manifest.kind, id: manifest.id }).toEqual({ kind, id });
    }
  });

  it("rejects a manifest with an unknown kind", () => {
    const result = moduleManifestSchema.safeParse({
      ...validManifest,
      kind: "voice",
    });
    expect(result.success).toBe(false);
  });

  it("rejects an id that is not kebab-case", () => {
    const result = moduleManifestSchema.safeParse({
      ...validManifest,
      id: "Composio_Browser",
    });
    expect(result.success).toBe(false);
  });
});

// Pruning drops `# @module <id>` ... `# @end <id>` blocks, so each module's env must sit inside its own.
const envExampleBlocks = () => {
  const lines = readFileSync(
    join(modulesRoot, "..", "..", ".env.example"),
    "utf8",
  ).split("\n");
  const blocks = new Map<string, string[]>();
  const outside: string[] = [];
  lines.reduce<string | undefined>((open, line) => {
    const start = /^# @module (\S+)$/.exec(line)?.[1];
    const name = /^#?\s*([A-Z][A-Z0-9_]*)=/.exec(line)?.[1];
    if (start !== undefined) blocks.set(start, []);
    if (name !== undefined) (blocks.get(open ?? "") ?? outside).push(name);
    return line === `# @end ${open}` ? undefined : (start ?? open);
  }, undefined);
  return { blocks, outside };
};

describe(".env.example", () => {
  it("lists each module's env vars inside its own @module block", () => {
    const { blocks, outside } = envExampleBlocks();
    for (const { kind, id } of allModules) {
      const manifest = moduleManifestSchema.parse(
        JSON.parse(
          readFileSync(join(modulesRoot, kind, id, "module.json"), "utf8"),
        ),
      );
      const names = manifest.env.map(({ name }) => name);
      expect(blocks.get(id) ?? [], id).toEqual(names);
      for (const name of names) expect(outside).not.toContain(name);
    }
  });

  it("has no block for a module that is not on disk", () => {
    const ids = allModules.map(({ id }) => id);
    for (const blockId of envExampleBlocks().blocks.keys()) {
      expect(ids).toContain(blockId);
    }
  });
});

const manifestOf = (kind: string, id: string) =>
  moduleManifestSchema.parse(
    JSON.parse(
      readFileSync(join(modulesRoot, kind, id, "module.json"), "utf8"),
    ),
  );

// A module's env.ts exports the Zod shape it validates as `envSchema`, next to the parsed `env`.
const moduleEnvShape = z.object({
  envSchema: z.record(z.string(), z.looseObject({})),
});

describe("module env and packages", () => {
  it("every module.json env name is validated in that module's env.ts, and nothing else is", async () => {
    for (const { kind, id } of allModules) {
      const names = manifestOf(kind, id).env.map(({ name }) => name);
      const envFile = join(modulesRoot, kind, id, "env.ts");
      if (!existsSync(envFile)) {
        expect(names, `${kind}/${id} lists env but has no env.ts`).toEqual([]);
        continue;
      }
      const { envSchema } = moduleEnvShape.parse(await import(envFile));
      expect(Object.keys(envSchema).sort(), `${kind}/${id}/env.ts`).toEqual(
        [...names].sort(),
      );
    }
  });

  it("every module.json package is a dependency in package.json", () => {
    const packageJson = z
      .object({
        dependencies: z.record(z.string(), z.string()).default({}),
        devDependencies: z.record(z.string(), z.string()).default({}),
      })
      .parse(
        JSON.parse(
          readFileSync(join(modulesRoot, "..", "..", "package.json"), "utf8"),
        ),
      );
    const installed = Object.keys({
      ...packageJson.dependencies,
      ...packageJson.devDependencies,
    });
    for (const { kind, id } of allModules) {
      for (const name of manifestOf(kind, id).packages) {
        expect(installed, `${kind}/${id} lists ${name}`).toContain(name);
      }
    }
  });
});

describe("module registries", () => {
  it("the committed registry equals its filled template", () => {
    for (const kind of moduleKinds) {
      const templatePath = join(modulesRoot, kind, "index.template.ts");
      if (!existsSync(templatePath)) continue;
      const filled = fillRegistryTemplate(
        readFileSync(templatePath, "utf8"),
        kind,
        moduleIdsOf(kind),
      );
      expect(readFileSync(join(modulesRoot, kind, "index.ts"), "utf8")).toBe(
        filled,
      );
    }
  });

  it.each(moduleKinds)(
    "filled template is Prettier-clean for any subset of modules: %s",
    async (kind) => {
      const template = readFileSync(
        join(modulesRoot, kind, "index.template.ts"),
        "utf8",
      ).toString();
      const filepath = join(modulesRoot, kind, "index.ts");
      const config = { ...(await resolveConfig(filepath)), filepath };
      const subsets = [
        [],
        ["alpha"],
        ["alpha", "beta-gamma"],
        ["alpha", "beta-gamma", "delta-epsilon-zeta", "eta-theta-iota"],
      ];
      for (const ids of subsets) {
        const filled = fillRegistryTemplate(template, kind, ids);
        expect(await check(filled, config)).toBe(true);
        expect(await format(filled, config)).toBe(filled);
      }
    },
  );
});

describe("module stubs", () => {
  it("the installed memory preset has real Better Memory plugins", () => {
    expect(memoryPreset.plugins.length).toBeGreaterThan(0);
  });

  it("names the missing feature in plain words", () => {
    expect(
      new NotImplementedModuleError("The Slack channel", "channels/slack")
        .userMessage,
    ).toBe(
      "The Slack channel isn't built yet in this app. Build it in src/modules/channels/slack, or run python setup.py again from your downloaded Totalbot folder and pick a different option.",
    );
  });

  it("reaches the client as 501 Not Implemented with its own copy, not the generic sentence", () => {
    const result = toTRPCError(
      new NotImplementedModuleError("The Slack channel", "channels/slack"),
    );
    expect(result.code).toBe("NOT_IMPLEMENTED");
    expect(getHTTPStatusCodeFromError(result)).toBe(501);
    expect(result.message).toBe(
      "The Slack channel isn't built yet in this app. Build it in src/modules/channels/slack, or run python setup.py again from your downloaded Totalbot folder and pick a different option.",
    );
  });
});
