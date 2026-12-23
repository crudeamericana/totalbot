import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { afterEach, expect, it, vi } from "vitest";

const spawn = vi.hoisted(() =>
  vi.fn<
    (
      command: string,
      args: string[],
      options: { cwd: string; env?: object },
    ) => unknown
  >(),
);
vi.mock("node:child_process", () => ({ spawn }));

const { runLocalBin } = await import("./run-local-bin.ts");

afterEach(() => spawn.mockReset());

function fakeChild(code: number, output: string) {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
  });
  queueMicrotask(() => {
    child.stdout.end(output);
    child.stderr.end();
    setImmediate(() => child.emit("close", code));
  });
  return child;
}

it("spawns the running node on the pinned pnpm entry, never a bare pnpm", async () => {
  spawn.mockReturnValue(fakeChild(0, "done"));

  const result = await runLocalBin("pnpm", ["--version"], { cwd: "/tmp" });

  const [command = "", args = [], options] = spawn.mock.calls[0] ?? [];
  expect(command).toBe(process.execPath);
  expect(args[0]).toMatch(/pnpm[\\/]bin[\\/]pnpm\.mjs$/);
  expect(args.slice(1)).toEqual(["--version"]);
  expect(options?.cwd).toBe("/tmp");
  expect(result).toEqual({ code: 0, output: "done" });
});

it("returns a failing exit code with its output", async () => {
  spawn.mockReturnValue(fakeChild(1, "boom"));
  expect(await runLocalBin("pnpm", ["x"], { cwd: "/tmp" })).toEqual({
    code: 1,
    output: "boom",
  });
});

it("inherits the caller's env by default and not with inheritEnv false", async () => {
  vi.stubEnv("SOME_TOKEN", "t");
  spawn.mockReturnValue(fakeChild(0, ""));
  await runLocalBin("pnpm", ["x"], { cwd: "/tmp", env: { A: "1" } });
  spawn.mockReturnValue(fakeChild(0, ""));
  await runLocalBin("pnpm", ["x"], {
    cwd: "/tmp",
    env: { A: "1" },
    inheritEnv: false,
  });
  const [inherited, isolated] = spawn.mock.calls.map((call) =>
    Object.entries(call[2].env ?? {}).flatMap(([key, value]) =>
      value === undefined ? [] : [key],
    ),
  );
  expect(inherited).toContain("SOME_TOKEN");
  expect(isolated).toEqual(["A"]);
  vi.unstubAllEnvs();
});
