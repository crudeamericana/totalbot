import { describe, expect, it } from "vitest";
import { composioUserId, memoryIds } from "~/server/identity";

describe("identity", () => {
  it("memoryIds maps bot→user, owner→group, thread→session", () => {
    expect(memoryIds({ id: "bot_1", ownerId: "owner_1" }, "thread_1")).toEqual({
      userId: "bot_1",
      groupId: "owner_1",
      sessionId: "thread_1",
    });
  });

  it("composioUserId is the owner id", () => {
    expect(composioUserId("owner_1")).toBe("owner_1");
  });
});
