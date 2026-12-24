import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { addPhoneInput } from "~/server/api/routers/channels/add-phone.schema";
import {
  PhotonCapacityError,
  PhotonRequestError,
} from "~/server/clients/photon/errors";
import { keepFakeChannels } from "~/server/testing/fake-channel-modules";
import { createTestCaller } from "~/server/testing/test-caller";
import { createTestDb } from "~/server/testing/test-db";

const photon = vi.hoisted(() => ({
  createSharedLine: vi.fn(async (_input: { phone: string }) => ({
    assignmentId: "pho_asg_1",
    botNumber: "+15550000001",
  })),
  releaseSharedLine: vi.fn(async (_assignmentId: string) => undefined),
  findSharedLine: vi.fn(
    async (_input: {
      phone: string;
    }): Promise<{ assignmentId: string; botNumber: string } | null> => ({
      assignmentId: "pho_asg_7",
      botNumber: "+15550000007",
    }),
  ),
}));
vi.mock("~/server/clients/photon/create-shared-line", () => ({
  createSharedLine: photon.createSharedLine,
}));
vi.mock("~/server/clients/photon/release-shared-line", () => ({
  releaseSharedLine: photon.releaseSharedLine,
}));
vi.mock("~/server/clients/photon/find-shared-line", () => ({
  findSharedLine: photon.findSharedLine,
}));
vi.mock("~/modules/channels", async () => {
  const { fakeChannelModules } =
    await import("~/server/testing/fake-channel-modules");
  return { channelModules: fakeChannelModules };
});

const testDatabase = await createTestDb();
const { db } = testDatabase;

beforeEach(async () => {
  await testDatabase.reset();
  keepFakeChannels(["imessage", "slack", "telegram"]);
  await db.user.createMany({
    data: [
      { id: "owner-1", name: "One", email: "one@example.com" },
      { id: "owner-2", name: "Two", email: "two@example.com" },
    ],
  });
});
afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await testDatabase.close();
});

const linkPhone = (ownerId: string) =>
  db.channelLink.create({
    data: {
      ownerId,
      channel: "imessage",
      externalId: "+15550000000",
      details: {
        channel: "imessage",
        assignmentId: "pho_asg_0",
        botNumber: "+15550000009",
      },
    },
  });

describe("channels.addPhone", () => {
  it("gives the number a shared line and links it", async () => {
    const result = await createTestCaller({
      db,
      userId: "owner-1",
    }).channels.addPhone({ phone: "+15550000000" });
    expect(result).toEqual({ botNumber: "+15550000001" });
    // The phone alone: Photon would email an invite to an address.
    expect(photon.createSharedLine).toHaveBeenCalledWith({
      phone: "+15550000000",
    });
    const link = await db.channelLink.findFirstOrThrow();
    expect(link).toMatchObject({
      ownerId: "owner-1",
      channel: "imessage",
      externalId: "+15550000000",
      details: {
        channel: "imessage",
        assignmentId: "pho_asg_1",
        botNumber: "+15550000001",
      },
    });
  });

  it("returns the existing line when the owner adds the same number again", async () => {
    await linkPhone("owner-1");
    const result = await createTestCaller({
      db,
      userId: "owner-1",
    }).channels.addPhone({ phone: "+15550000000" });
    expect(result).toEqual({ botNumber: "+15550000009" });
    expect(photon.createSharedLine).not.toHaveBeenCalled();
  });

  it("refuses a number another account has", async () => {
    await linkPhone("owner-2");
    await expect(
      createTestCaller({ db, userId: "owner-1" }).channels.addPhone({
        phone: "+15550000000",
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "That number is already connected to another account.",
    });
    expect(photon.createSharedLine).not.toHaveBeenCalled();
  });

  it("releases the new line when another account links the number first", async () => {
    photon.createSharedLine.mockImplementationOnce(async () => {
      await linkPhone("owner-2");
      return { assignmentId: "pho_asg_1", botNumber: "+15550000001" };
    });
    await expect(
      createTestCaller({ db, userId: "owner-1" }).channels.addPhone({
        phone: "+15550000000",
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "That number is already connected to another account.",
    });
    expect(photon.releaseSharedLine).toHaveBeenCalledWith("pho_asg_1");
  });

  const assignmentExists = () =>
    new PhotonRequestError({
      path: "/platforms/imessage/assignments",
      status: 409,
      code: "ASSIGNMENT_EXISTS",
    });

  it("adopts the line a number already holds when no account here has it", async () => {
    photon.createSharedLine.mockRejectedValueOnce(assignmentExists());
    const result = await createTestCaller({
      db,
      userId: "owner-1",
    }).channels.addPhone({ phone: "+15550000000" });
    expect(result).toEqual({ botNumber: "+15550000007" });
    expect(photon.findSharedLine).toHaveBeenCalledWith({
      phone: "+15550000000",
    });
    expect(await db.channelLink.findFirstOrThrow()).toMatchObject({
      ownerId: "owner-1",
      details: {
        channel: "imessage",
        assignmentId: "pho_asg_7",
        botNumber: "+15550000007",
      },
    });
    expect(photon.releaseSharedLine).not.toHaveBeenCalled();
  });

  it("asks to try again when the line it would adopt is gone", async () => {
    photon.createSharedLine.mockRejectedValueOnce(assignmentExists());
    photon.findSharedLine.mockResolvedValueOnce(null);
    await expect(
      createTestCaller({ db, userId: "owner-1" }).channels.addPhone({
        phone: "+15550000000",
      }),
    ).rejects.toMatchObject({
      code: "BAD_GATEWAY",
      message: "Couldn't reach Photon. Try again in a minute.",
    });
    expect(await db.channelLink.count()).toBe(0);
  });

  it("releases the new line when the link cannot be saved", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(db.channelLink, "create").mockRejectedValueOnce(
      new Error("connection lost"),
    );
    await expect(
      createTestCaller({ db, userId: "owner-1" }).channels.addPhone({
        phone: "+15550000000",
      }),
    ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    expect(photon.releaseSharedLine).toHaveBeenCalledWith("pho_asg_1");
  });

  it("keeps an adopted line when another account links the number first", async () => {
    photon.createSharedLine.mockRejectedValueOnce(assignmentExists());
    photon.findSharedLine.mockImplementationOnce(async () => {
      await linkPhone("owner-2");
      return { assignmentId: "pho_asg_0", botNumber: "+15550000009" };
    });
    await expect(
      createTestCaller({ db, userId: "owner-1" }).channels.addPhone({
        phone: "+15550000000",
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "That number is already connected to another account.",
    });
    expect(photon.releaseSharedLine).not.toHaveBeenCalled();
  });

  it("passes Photon's capacity sentence through and links nothing", async () => {
    photon.createSharedLine.mockRejectedValueOnce(new PhotonCapacityError());
    await expect(
      createTestCaller({ db, userId: "owner-1" }).channels.addPhone({
        phone: "+15550000000",
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "This bot has reached its limit of 25 iMessage numbers.",
    });
    expect(await db.channelLink.count()).toBe(0);
  });

  it("rejects a number without its country code", () => {
    expect(
      addPhoneInput.safeParse({ phone: "4155550123" }).error?.issues,
    ).toMatchObject([
      {
        path: ["phone"],
        message: "Enter the number with its country code, like +14155550123.",
      },
    ]);
    expect(addPhoneInput.safeParse({ phone: " +14155550123 " }).data).toEqual({
      phone: "+14155550123",
    });
  });

  it("refuses when this app has no iMessage", async () => {
    keepFakeChannels(["telegram"]);
    await expect(
      createTestCaller({ db, userId: "owner-1" }).channels.addPhone({
        phone: "+15550000000",
      }),
    ).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message:
        "iMessage isn't set up for this app. Run python setup.py again from your downloaded Totalbot folder to add it.",
    });
  });

  it("rejects an anonymous caller", async () => {
    await expect(
      createTestCaller({ db }).channels.addPhone({ phone: "+15550000000" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
