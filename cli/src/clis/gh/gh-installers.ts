import type { Machine, Platform } from "../machine.ts";

export type Installer = { command: string; args: string[]; shown: string };

const installLinks: Record<Platform, string> = {
  darwin: "https://cli.github.com",
  win32: "https://cli.github.com",
  linux: "https://github.com/cli/cli/blob/trunk/docs/install_linux.md",
  other: "https://cli.github.com",
};

export const ghInstallLink = (platform: Platform) => installLinks[platform];

/** Homebrew on macOS, winget on Windows, when they are there; nothing elsewhere (Linux installs differ by distribution). */
export async function findGhInstaller(
  machine: Machine,
): Promise<Installer | undefined> {
  const options: Partial<Record<Platform, Installer>> = {
    darwin: {
      command: "brew",
      args: ["install", "gh"],
      shown: "brew install gh",
    },
    win32: {
      command: "winget",
      args: ["install", "--id", "GitHub.cli", "--exact", "--source", "winget"],
      shown: "winget install --id GitHub.cli",
    },
  };
  const installer = options[machine.platform];
  if (installer === undefined) return undefined;
  const present = await machine.run(installer.command, ["--version"], {
    timeoutMs: 15_000,
  });
  return present.code === 0 ? installer : undefined;
}
