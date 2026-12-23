import { callPhoton, type PhotonToken } from "./call-photon.ts";
import {
  operationInProgress,
  telegramOperationReadSchema,
  type TelegramOperationRead,
} from "./telegram-schemas.ts";
import { waitMs } from "./wait-ms.ts";

const intervalMs = 5000;
const timeoutMs = 60 * 60_000;

/** Reads the Telegram bot setup every 5 seconds until it ends, for up to 60 minutes; undefined when it is still running then. */
export async function waitForTelegramBot(
  token: PhotonToken,
  projectId: string,
  operationId: string,
): Promise<TelegramOperationRead | undefined> {
  const read = () =>
    callPhoton({
      token,
      method: "GET",
      path: `/v1/projects/${encodeURIComponent(projectId)}/platforms/operations/${encodeURIComponent(operationId)}`,
      schema: telegramOperationReadSchema,
      step: "channels",
    });
  async function next(
    waitedMs: number,
  ): Promise<TelegramOperationRead | undefined> {
    if (waitedMs >= timeoutMs) return undefined;
    await waitMs(intervalMs);
    const latest = await read();
    if (operationInProgress(latest.operation.state))
      return next(waitedMs + intervalMs);
    return latest.resource === undefined &&
      latest.operation.state === "succeeded"
      ? read()
      : latest;
  }
  return next(0);
}
