import { spawn as nodeSpawn } from "node:child_process";

type Opener = (url: string) => { command: string; args: string[] };

const openers: Record<"darwin" | "win32" | "other", Opener> = {
  darwin: (url) => ({ command: "open", args: [url] }),
  win32: (url) => ({
    command: "rundll32",
    args: ["url.dll,FileProtocolHandler", url],
  }),
  other: (url) => ({ command: "xdg-open", args: [url] }),
};

/** Best-effort: opens a URL in the default browser and ignores any failure; callers always print the URL too. */
export function openBrowser(
  url: string,
  deps: {
    platform?: NodeJS.Platform;
    spawn?: (
      command: string,
      args: string[],
      options: { detached: boolean; stdio: "ignore" },
    ) => { on(event: "error", listener: () => void): unknown; unref(): void };
  } = {},
): void {
  const platform = deps.platform ?? process.platform;
  const { command, args } =
    openers[platform === "darwin" || platform === "win32" ? platform : "other"](
      url,
    );
  const child = (deps.spawn ?? nodeSpawn)(command, args, {
    detached: true,
    stdio: "ignore",
  });
  child.on("error", () => undefined);
  child.unref();
}
