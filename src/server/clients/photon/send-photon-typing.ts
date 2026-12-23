import "server-only";
import { photonRequest } from "~/server/clients/photon/photon-request";

/** Shows the agent typing in a space (iMessage and Telegram direct chats); the next message clears it. */
export const sendPhotonTyping = async (input: {
  spaceId: string;
  senderId: string;
}): Promise<void> => {
  await photonRequest({
    method: "POST",
    path: "/messages",
    body: {
      spaceId: input.spaceId,
      senderId: input.senderId,
      content: { type: "typing", active: true },
    },
  });
};
