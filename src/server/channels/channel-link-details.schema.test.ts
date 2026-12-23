import { describe, expect, it } from "vitest";
import { channelLinkDetails } from "~/server/channels/channel-link-details.schema";

const slack = {
  channel: "slack",
  connectedAccountId: "ca_example",
  triggerId: "ti_example",
  teamId: "T0EXAMPLE",
  slackUserId: "U0EXAMPLE",
  botUserId: "U0BOTEXAMPLE",
  teamName: "Example Team",
  userName: "Example Person",
} as const;

describe("channelLinkDetails", () => {
  it("parses each channel's details", () => {
    const imessage = {
      channel: "imessage",
      assignmentId: "assignment_example",
      botNumber: "+14155550100",
    } as const;
    const telegram = { channel: "telegram", displayName: null } as const;
    expect(channelLinkDetails.parse(slack)).toEqual(slack);
    expect(channelLinkDetails.parse(imessage)).toEqual(imessage);
    expect(channelLinkDetails.parse(telegram)).toEqual(telegram);
    expect(
      channelLinkDetails.parse({ channel: "telegram", displayName: "Sam" }),
    ).toEqual({ channel: "telegram", displayName: "Sam" });
  });

  it("parses a Slack link waiting for its code", () => {
    const waiting = { ...slack, slackUserId: null, userName: null };
    expect(channelLinkDetails.parse(waiting)).toEqual(waiting);
  });

  it("rejects slack details missing triggerId", () => {
    const { triggerId: _triggerId, ...withoutTrigger } = slack;
    expect(channelLinkDetails.safeParse(withoutTrigger).success).toBe(false);
  });
});

describe("channelLinkDetails address", () => {
  const address = { spaceId: "pho_spc_1", senderId: "pho_usr_agent" };

  it("parses a Photon link with or without an address", () => {
    const telegram = { channel: "telegram", displayName: null } as const;
    expect(channelLinkDetails.parse({ ...telegram, address })).toEqual({
      ...telegram,
      address,
    });
    expect(
      channelLinkDetails.parse({ ...telegram, address: null }),
    ).toMatchObject({ address: null });
  });
});
