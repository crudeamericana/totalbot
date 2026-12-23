import { describe, expect, it } from "vitest";
import { jobPayload, ownerInput, workerInput, payloadDigest } from "./contract";
describe("computer contract", () => {
  it("denies absolute and traversing paths and arbitrary execution", () => {
    for (const path of [
      "/secret",
      "../secret",
      "a/../secret",
      "a\\b",
      "a//b",
      "a/./b",
    ])
      expect(jobPayload.safeParse({ op: "read_file", path }).success).toBe(
        false,
      );
    expect(jobPayload.safeParse({ op: "run_code", path: "a" }).success).toBe(
      false,
    );
  });
  it("rejects supplied owner identities", () => {
    expect(
      ownerInput.safeParse({ action: "provision", ownerId: "other" }).success,
    ).toBe(false);
    expect(
      workerInput.safeParse({ action: "lease", ownerId: "other" }).success,
    ).toBe(false);
  });
  it("binds exact payload", () => {
    expect(payloadDigest({ op: "write_file", path: "a", text: "1" })).not.toBe(
      payloadDigest({ op: "write_file", path: "a", text: "2" }),
    );
  });
});
