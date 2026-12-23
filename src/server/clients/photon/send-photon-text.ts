import "server-only";
import { photonRequest } from "~/server/clients/photon/photon-request";
import { splitMessage } from "~/server/clients/photon/split-message";

/** Sends `text` to a space as the agent, one message per part of at most `limit` characters, in order. */
export const sendPhotonText = async (input: {
  spaceId: string;
  senderId: string;
  text: string;
  limit: number;
}): Promise<void> => {
  for (const part of splitMessage(input.text, input.limit)) {
    await photonRequest({
      method: "POST",
      path: "/messages",
      body: {
        spaceId: input.spaceId,
        senderId: input.senderId,
        content: { type: "text", format: "plain", text: part },
      },
    });
  }
};
