import type { ChannelLink, PrismaClient } from "~/generated/prisma/client";
import type { ComposioTriggerEvent } from "~/server/agent/run-source";
import type { PhotonEvent } from "~/server/clients/photon/photon-event.schema";

/** @public Used by consumers of the registry. */
export type ChannelId = "slack" | "telegram" | "imessage";

/** @public Sends back to the conversation a message came from, for the inbound handler. */
export type ReplyTarget = {
  send: (text: string) => Promise<void>;
  typing: () => Promise<void>;
};

/** @public A person's message, normalized. `ownerId` is known only when the service says who they are (Slack); otherwise `ChannelLink` resolves `externalId`. */
export type InboundMessage = {
  channel: ChannelId;
  externalId: string;
  ownerId: string | null;
  text: string;
  reply: ReplyTarget;
  /** Photon's space and agent for this message, which `ChannelModule.send` needs to reach the person later. */
  address?: { spaceId: string; senderId: string };
  /**
   * Set when the owner's link waits for its code (Slack): the sender as the link would name them if they claim it, the
   * thread the message is in, and whether it @mentioned the bot (only a mention claims; any post of a code spends it).
   */
  pending?: {
    senderId: string;
    senderExternalId: string;
    thread: string;
    mentioned: boolean;
  };
};

/** How a person connects from Settings: a link the app makes (Slack, Telegram) or their phone number (iMessage). */
type ChannelConnect =
  | {
      kind: "link";
      createLink: (input: {
        db: PrismaClient;
        ownerId: string;
        now: Date;
      }) => Promise<string>;
      /** For a link that returns to Settings (Slack): links what the person just connected. */
      finishLink?: (input: {
        db: PrismaClient;
        ownerId: string;
        now: Date;
      }) => Promise<Pick<ChannelLink, "externalId" | "details">>;
    }
  | { kind: "phone" };

export type ChannelModule = {
  id: ChannelId;
  source: "photon" | "composio";
  /** Null for anything the bot should not answer: other events, its own messages, non-text content. */
  parse: (
    event: PhotonEvent | ComposioTriggerEvent,
    deps: { db: PrismaClient },
  ) => Promise<InboundMessage | null>;
  /** Ends the not-connected reply, for example "connect Telegram in Settings". */
  connectHint: string;
  connect: ChannelConnect;
  /** A message outside a conversation (a routine's output); `text` already carries any bot-name prefix. Throws `BotstackError`s. */
  send: (input: {
    link: ChannelLink;
    text: string;
    botName: string;
  }) => Promise<void>;
};
