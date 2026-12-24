import { describe, expect, it, vi } from "vitest";
import { runInstabox, wakeConfig } from "./instabox";
const env = {
  TOTALBOT_INSTABOX_OWNER_ID: "a",
  TOTALBOT_INSTABOX_MACHINE_ID: "m_valid",
  INSTABOX_API_KEY: "test-secret",
  BETTER_AUTH_URL: "https://office.test",
};
const config = wakeConfig("a", env)!;
const response = (data: unknown, status = 200) =>
  Response.json(data, { status });
describe("fixed InstaBox wake path", () => {
  it("rejects missing config or other owners", () => {
    expect(wakeConfig("b", env)).toBeNull();
    expect(
      wakeConfig("a", { ...env, TOTALBOT_INSTABOX_MACHINE_ID: "../../bad" }),
    ).toBeNull();
  });
  it("executes one fixed command, does not disclose provider output", async () => {
    const fake = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        response({ exitCode: 0, timedOut: false, stdout: "hidden" }),
      );
    expect(await runInstabox(config, fake)).toEqual({
      workerWindowCompleted: true,
    });
    const [url, options] = fake.mock.calls[0]!;
    expect(url).toBe("https://api.instabox.sh/v1/machines/m_valid/exec");
    expect(options?.redirect).toBe("error");
    expect(JSON.parse(options?.body as string)).not.toHaveProperty("cmd");
    expect(options?.body).not.toContain("test-secret");
    expect(fake).toHaveBeenCalledTimes(1);
  });
  it("starts only after exact not-running refusal; uses operation proof", async () => {
    const fake = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        response({ error: { code: "machine_not_running" } }, 409),
      )
      .mockResolvedValueOnce(
        response({ id: "op_1", machineId: "m_valid", state: "running" }, 202),
      )
      .mockResolvedValueOnce(
        response({ id: "op_1", machineId: "m_valid", state: "succeeded" }),
      )
      .mockResolvedValueOnce(response({ exitCode: 0, timedOut: false }));
    expect(await runInstabox(config, fake, async () => {})).toEqual({
      workerWindowCompleted: true,
    });
    expect(fake.mock.calls.map(([u]) => u)).toEqual([
      "https://api.instabox.sh/v1/machines/m_valid/exec",
      "https://api.instabox.sh/v1/machines/m_valid/start",
      "https://api.instabox.sh/v1/operations/op_1",
      "https://api.instabox.sh/v1/machines/m_valid/exec",
    ]);
    expect(fake.mock.calls[1]?.[1]?.headers).toHaveProperty("Idempotency-Key");
  });
  it("never retries ambiguous provider failures", async () => {
    const fake = vi.fn<typeof fetch>().mockRejectedValue(new Error("timeout"));
    await expect(runInstabox(config, fake)).rejects.toThrow();
    expect(fake).toHaveBeenCalledTimes(1);
  });
});
