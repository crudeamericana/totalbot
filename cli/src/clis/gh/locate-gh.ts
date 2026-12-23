import type { Machine, Platform } from "../machine.ts";

// Where gh's installers put it, for a terminal whose PATH predates the install (Windows after winget).
const installFolders: Record<Platform, (env: Machine["env"]) => string[]> = {
  darwin: () => ["/opt/homebrew/bin/gh", "/usr/local/bin/gh"],
  win32: (env) => [
    `${env.ProgramFiles ?? "C:\\Program Files"}\\GitHub CLI\\gh.exe`,
    ...(env.LOCALAPPDATA === undefined
      ? []
      : [`${env.LOCALAPPDATA}\\Programs\\GitHub CLI\\gh.exe`]),
  ],
  linux: () => [
    "/usr/bin/gh",
    "/usr/local/bin/gh",
    "/home/linuxbrew/.linuxbrew/bin/gh",
  ],
  other: () => [],
};

/** The command that runs the GitHub CLI: `gh` when it is on PATH, else its full path in a standard install folder. */
export async function locateGh(machine: Machine): Promise<string | undefined> {
  const candidates = [
    "gh",
    ...installFolders[machine.platform](machine.env).filter(machine.isFile),
  ];
  for (const candidate of candidates) {
    const result = await machine.run(candidate, ["--version"], {
      timeoutMs: 15_000,
    });
    if (result.code === 0) return candidate;
  }
  return undefined;
}
