import { describe, expect, it } from "vitest";
import { openBrowser } from "./open-browser.ts";

const url =
  "https://github.com/settings/applications/new?a=1&b=2&oauth_application%5Bname%5D=x";

function run(platform: NodeJS.Platform) {
  const calls: [string, string[]][] = [];
  openBrowser(url, {
    platform,
    spawn: (command, args) => {
      calls.push([command, args]);
      return { on: () => undefined, unref: () => undefined };
    },
  });
  return calls[0];
}

describe("openBrowser", () => {
  it("uses rundll32 on Windows with the whole URL as one argument", () => {
    expect(run("win32")).toEqual([
      "rundll32",
      ["url.dll,FileProtocolHandler", url],
    ]);
  });

  it("uses open on macOS and xdg-open elsewhere", () => {
    expect(run("darwin")).toEqual(["open", [url]]);
    expect(run("linux")?.[0]).toBe("xdg-open");
  });
});
