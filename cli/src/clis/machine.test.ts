import { expect, it } from "vitest";
import { realMachine } from "./machine.ts";

const node = (script: string, options = {}) =>
  realMachine.run(process.execPath, ["-e", script], options);

it("captures stdout as bytes, stderr as text and the exit code", async () => {
  const out = await node(
    "process.stdout.write('hi'); process.stderr.write('warn'); process.exit(3)",
  );
  expect(out).toEqual({ code: 3, stdout: Buffer.from("hi"), stderr: "warn" });
});

it("writes stdin, so secrets never go on the command line", async () => {
  const out = await node("process.stdin.pipe(process.stdout)", {
    stdin: "secret",
  });
  expect(out.stdout.toString()).toBe("secret");
});

it("is code 127 for a command that isn't installed", async () => {
  expect((await realMachine.run("botstack-no-such-command", [])).code).toBe(
    127,
  );
});

it("is code 124 past its timeout", async () => {
  const out = await node("setTimeout(() => {}, 10000)", { timeoutMs: 200 });
  expect(out.code).toBe(124);
});
