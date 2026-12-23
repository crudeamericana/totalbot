import { describe, expect, it } from "vitest";
import { lintFixture } from "../_utils/lint-fixture.ts";

const lint = (code: string, filePath: string) =>
  lintFixture(code, filePath, "no-module-internals");
const channel =
  'import { telegramChannel } from "~/modules/channels/telegram/channel";';

describe("no-module-internals", () => {
  it("flags a module's internals imported from outside the kind", async () => {
    expect(await lint(channel, "src/server/agent/x.ts")).toHaveLength(1);
  });
  it("flags a sibling module of the same kind", async () => {
    const file = "src/modules/channels/slack/x.ts";
    expect(await lint(channel, file)).toHaveLength(1);
  });
  it("flags a relative import of a sibling module", async () => {
    const code = 'import { telegramChannel } from "../telegram/channel";';
    expect(await lint(code, "src/modules/channels/slack/x.ts")).toHaveLength(1);
  });
  it("flags a module of another kind", async () => {
    const file = "src/modules/memory-presets/hermes/x.ts";
    expect(await lint(channel, file)).toHaveLength(1);
  });
  it("flags an export-from of internals", async () => {
    const code =
      'export { telegramChannel } from "~/modules/channels/telegram/channel";';
    expect(await lint(code, "src/server/agent/x.ts")).toHaveLength(1);
  });
  it("allows the kind's registry to import the module", async () => {
    expect(await lint(channel, "src/modules/channels/index.ts")).toHaveLength(
      0,
    );
  });
  it("allows a module to import its own internals", async () => {
    const file = "src/modules/channels/telegram/x.ts";
    expect(await lint(channel, file)).toHaveLength(0);
  });
  it("allows importing the registry and the kind's types anywhere", async () => {
    const code = `import { channelModules } from "~/modules/channels";
import type { ChannelModule } from "~/modules/channels/types";`;
    expect(await lint(code, "src/server/agent/x.ts")).toHaveLength(0);
    expect(await lint(code, "src/modules/channels/telegram/x.ts")).toHaveLength(
      0,
    );
  });
});
